import { SourceRegistry } from "../models/SourceRegistry.model.js";
import {
  CanonicalJob,
  ICanonicalJobDocument,
} from "../models/CanonicalJob.model.js";
import { DeduplicationService } from "./deduplication.service.js";
import { AlertDispatcherService } from "./alert-dispatcher.service.js";
import { parseJD } from "./jd-parser.service.js";
import { safeFetchText } from "../utils/url-guard.js";
import { normalizeEmploymentType } from "../utils/employment-type.js";
import { escapeRegex } from "../utils/skill-matcher.js";
import { URL } from "url";
import { IJobIngestionInput } from "@jobtailor/shared-types";

export class IngestionService {
  /**
   * Helper to ensure basic sources exist in the SourceRegistry.
   * Uses upsert so concurrent ingestJob calls (e.g. the source-poller
   * fanning out across sources) do not race on the unique `name` index.
   * A duplicate-key error means a concurrent call just inserted the row —
   * the desired end state either way — so it is swallowed, not fatal.
   */
  static async ensureDefaultSources() {
    const upsertDefault = async (
      filter: Record<string, unknown>,
      insert: Record<string, unknown>,
    ) => {
      try {
        await SourceRegistry.updateOne(
          filter,
          { $setOnInsert: insert },
          {
            upsert: true,
          },
        );
      } catch (err) {
        const code = (err as { code?: number })?.code;
        if (code !== 11000) throw err; // E11000: another call won — fine.
      }
    };

    await upsertDefault(
      { sourceType: "manual_paste" },
      {
        name: "Manual Paste Ingest",
        sourceType: "manual_paste",
        baseUrl: "local://manual",
        crawlFrequency: 0,
        extractionStrategy: "manual_input",
        trustScore: 1.0,
        isEnabled: true,
      },
    );

    await upsertDefault(
      { name: "Public Job Page Ingest" },
      {
        sourceType: "public_job_page",
        baseUrl: "http://",
        crawlFrequency: 1440,
        extractionStrategy: "json_ld",
        trustScore: 0.8,
        isEnabled: true,
      },
    );
  }

  /**
   * Main unified ingestion pipeline.
   * All imports (paste, crawl, etc.) call this method after assembling the IJobIngestionInput object.
   */
  static async ingestJob(
    input: IJobIngestionInput,
  ): Promise<ICanonicalJobDocument> {
    await this.ensureDefaultSources();

    // 1. Normalize input
    const companyName = input.companyName.trim();
    const jobTitle = input.jobTitle.trim();
    const description = input.description.trim();
    const location = input.location?.trim() || "remote";
    const applyUrl = input.applyUrl?.trim();
    const sourceUrl = input.sourceUrl?.trim();

    // Determine workType from location/description text if not specified
    let workType = input.workType;
    if (!workType) {
      const locationLower = location.toLowerCase();
      const descLower = description.toLowerCase();
      const titleLower = jobTitle.toLowerCase();

      if (locationLower.includes("hybrid") || descLower.includes("hybrid")) {
        workType = "hybrid";
      } else if (
        locationLower.includes("onsite") ||
        locationLower.includes("on-site") ||
        descLower.includes("office only") ||
        descLower.includes("work from office")
      ) {
        workType = "onsite";
      } else {
        workType = "remote";
      }
    }

    const employmentType = input.employmentType?.trim()
      ? normalizeEmploymentType(input.employmentType)
      : "full-time";

    // 2. Resolve the source registry document
    let source = null;
    if (input.sourceType === "api_connector") {
      if (!input.sourceId) {
        throw new Error(
          "api_connector ingest requires a sourceId referencing an existing SourceRegistry entry",
        );
      }
      source = await SourceRegistry.findById(input.sourceId).lean();
      if (!source) {
        throw new Error(
          `api_connector ingest: SourceRegistry ${input.sourceId} not found`,
        );
      }
    } else if (input.sourceType === "manual_paste") {
      source = await SourceRegistry.findOne({ sourceType: "manual_paste" });
    } else {
      if (sourceUrl) {
        try {
          const parsedUrl = new URL(sourceUrl);
          const host = parsedUrl.hostname;
          source = await SourceRegistry.findOne({
            baseUrl: { $regex: escapeRegex(host), $options: "i" },
            isEnabled: true,
          });
        } catch (e) {
          // Ignored URL parsing error
        }
      }
      if (!source) {
        source = await SourceRegistry.findOne({
          sourceType: "public_job_page",
        });
      }
    }

    // 3. Derive dedupe key
    const dedupeKey = DeduplicationService.generateDedupeKey(
      companyName,
      jobTitle,
      location,
    );

    // 4. Derive description hash
    const descriptionHash =
      DeduplicationService.generateDescriptionHash(description);

    // 5. Call deduplication service
    const duplicate = await DeduplicationService.findDuplicate(
      applyUrl || sourceUrl,
      dedupeKey,
      descriptionHash,
    );

    // AUD-02 (audit 2026-12-31): only trusted connector ingestion may
    // mutate canonical text or reactivate a row. Paste/URL ingestion is
    // user-influenced input matched by company+title+location keys, so
    // letting it overwrite description (or resurrect a flagged job)
    // would let any authenticated user rewrite the global corpus.
    const trustedRefresh = input.sourceType === "api_connector";

    if (duplicate) {
      // 6. Re-activate / update existing canonical job (trusted only).
      // Text is refreshed on re-sighting: without this the stored body
      // freezes at first sight, so content drift is invisible and
      // salary can never corroborate a listing.
      if (trustedRefresh && duplicate.descriptionHash !== descriptionHash) {
        duplicate.description = description;
        duplicate.descriptionHash = descriptionHash;
        duplicate.descriptionHashChanges =
          (duplicate.descriptionHashChanges ?? 0) + 1;
      }
      duplicate.lastSeenAt = new Date();
      if (trustedRefresh) {
        duplicate.isActive = true;
        if (input.rawHtmlSnapshot) {
          duplicate.rawHtmlSnapshot = input.rawHtmlSnapshot;
        }
      }
      await duplicate.save();
      return duplicate;
    }

    // 7. Persist new canonical job. Two concurrent ingestJob calls can both
    // miss findDuplicate and then collide on the unique dedupeKey — that is
    // the M8 revival path: fetch the winner and treat it as a duplicate
    // instead of surfacing E11000.
    const confidence =
      input.sourceType === "manual_paste"
        ? 1.0
        : input.sourceType === "api_connector"
          ? 0.9
          : input.rawHtmlSnapshot
            ? 0.8
            : 0.4;
    let canonicalJob;
    try {
      canonicalJob = await CanonicalJob.create({
        sourceId: source?._id,
        sourceName:
          source?.name ||
          (input.sourceType === "manual_paste"
            ? "Manual Paste Ingest"
            : input.sourceType === "api_connector"
              ? input.sourceName
              : "Public URL Ingest"),
        sourceUrl,
        companyName,
        jobTitle,
        location,
        workType,
        employmentType,
        salaryRange: input.salaryRange,
        postedDate: input.postedDate || new Date(),
        applyUrl,
        description,
        structuredJD: input.structuredJD,
        rawHtmlSnapshot: input.rawHtmlSnapshot,
        extractionConfidence: confidence,
        dedupeKey,
        descriptionHash,
        firstSeenAt: new Date(),
        lastSeenAt: new Date(),
        isActive: true,
      });
    } catch (err) {
      const code = (err as { code?: number })?.code;
      if (code === 11000) {
        const winner = await CanonicalJob.findOne({ dedupeKey });
        if (winner) {
          winner.lastSeenAt = new Date();
          if (trustedRefresh) {
            winner.isActive = true;
            if (winner.descriptionHash !== descriptionHash) {
              winner.description = description;
              winner.descriptionHash = descriptionHash;
              winner.descriptionHashChanges =
                (winner.descriptionHashChanges ?? 0) + 1;
            }
            if (input.rawHtmlSnapshot) {
              winner.rawHtmlSnapshot = input.rawHtmlSnapshot;
            }
          }
          await winner.save();
          return winner;
        }
      }
      throw err;
    }

    // 8. Dispatch alerts for new canonical job
    AlertDispatcherService.dispatchAlertsForJob(canonicalJob).catch((err) => {
      console.error("Failed to dispatch alerts for job:", err);
    });

    return canonicalJob;
  }

  /**
   * Ingest a job from a manual copy-paste description
   */
  static async ingestFromPaste(params: {
    jobTitle: string;
    companyName: string;
    jdRawText: string;
    location?: string;
    workType?: "remote" | "hybrid" | "onsite";
    employmentType?: "full-time" | "part-time" | "contract" | "internship";
    salaryRange?: { min: number; max: number; currency: string };
  }): Promise<ICanonicalJobDocument> {
    const description = params.jdRawText.trim();

    // Attempt to extract structured fields using the AI JD Parser service (if available and text is long enough)
    let structuredJD;
    try {
      if (description.length > 50) {
        structuredJD = await parseJD(description);
      }
    } catch (e) {
      console.warn(
        "AI structured parse failed, falling back to simple mapping:",
        e,
      );
    }

    const input: IJobIngestionInput = {
      sourceType: "manual_paste",
      sourceName: "Manual Paste Ingest",
      companyName: params.companyName,
      jobTitle: params.jobTitle,
      location: params.location,
      workType: params.workType,
      employmentType: params.employmentType,
      salaryRange: params.salaryRange,
      description,
      structuredJD,
    };

    return this.ingestJob(input);
  }

  /**
   * Ingest a job by fetching and parsing a public URL
   */
  static async ingestFromUrl(urlStr: string): Promise<ICanonicalJobDocument> {
    const parsedUrl = new URL(urlStr);
    const host = parsedUrl.hostname;

    // Fetch raw HTML through the SSRF-safe fetcher (scheme/IP validation,
    // redirect re-validation, timeout, and 2 MB body cap)
    const { body: html } = await safeFetchText(urlStr);

    // 1. JSON-LD JobPosting Extraction
    const jsonLdRegex =
      /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
    let match;
    let jobPosting: any = null;

    while ((match = jsonLdRegex.exec(html)) !== null) {
      try {
        const json = JSON.parse(match[1].trim());
        const findJobPosting = (obj: any): any => {
          if (!obj) return null;
          if (Array.isArray(obj)) {
            for (const item of obj) {
              const res = findJobPosting(item);
              if (res) return res;
            }
          }
          if (obj["@type"] === "JobPosting" || obj.type === "JobPosting") {
            return obj;
          }
          if (obj["@graph"] && Array.isArray(obj["@graph"])) {
            return findJobPosting(obj["@graph"]);
          }
          return null;
        };

        const res = findJobPosting(json);
        if (res) {
          jobPosting = res;
          break;
        }
      } catch (e) {
        // Ignored
      }
    }

    let companyName = "";
    let jobTitle = "";
    let description = "";
    let location = "remote";
    let applyUrl = urlStr;
    let postedDate: Date | undefined;
    let employmentType: "full-time" | "part-time" | "contract" | "internship" =
      "full-time";

    if (jobPosting) {
      jobTitle = jobPosting.title || "";
      companyName =
        jobPosting.hiringOrganization?.name ||
        (typeof jobPosting.hiringOrganization === "string"
          ? jobPosting.hiringOrganization
          : "");
      description = jobPosting.description || "";
      applyUrl = jobPosting.url || urlStr;

      // Extract location
      if (jobPosting.jobLocation) {
        const locObj = jobPosting.jobLocation;
        if (locObj.address) {
          const addr = locObj.address;
          location =
            [addr.addressLocality, addr.addressRegion, addr.addressCountry]
              .filter(Boolean)
              .join(", ") || "remote";
        } else if (typeof locObj === "string") {
          location = locObj;
        }
      }

      // Extract posted date
      if (jobPosting.datePosted) {
        postedDate = new Date(jobPosting.datePosted);
      }

      // Employment type mapping
      if (jobPosting.employmentType) {
        const typeStr = String(jobPosting.employmentType).toLowerCase();
        if (typeStr.includes("part")) employmentType = "part-time";
        else if (typeStr.includes("contract") || typeStr.includes("temp"))
          employmentType = "contract";
        else if (typeStr.includes("intern")) employmentType = "internship";
      }
    } else {
      // 2. Fallback Metadata Extraction
      const extractMeta = (regex: RegExp, str: string): string => {
        const m = regex.exec(str);
        return m ? m[1].replace(/&amp;/g, "&").trim() : "";
      };

      const metaTitle =
        extractMeta(
          /<meta[^>]*property=["']og:title["'][^>]*content=["']([^"']+)["']/i,
          html,
        ) ||
        extractMeta(
          /<meta[^>]*name=["']twitter:title["'][^>]*content=["']([^"']+)["']/i,
          html,
        ) ||
        /<title>([^<]+)<\/title>/i.exec(html)?.[1] ||
        "";

      const metaDesc =
        extractMeta(
          /<meta[^>]*property=["']og:description["'][^>]*content=["']([^"']+)["']/i,
          html,
        ) ||
        extractMeta(
          /<meta[^>]*name=["']description["'][^>]*content=["']([^"']+)["']/i,
          html,
        );

      const metaSiteName = extractMeta(
        /<meta[^>]*property=["']og:site_name["'][^>]*content=["']([^"']+)["']/i,
        html,
      );

      jobTitle = metaTitle.split(/ at | - | \| /)[0]?.trim() || "Job Opening";
      companyName =
        metaSiteName ||
        metaTitle.split(/ at /)[1]?.trim() ||
        host.replace("www.", "").split(".")[0] ||
        "Unknown Company";
      description =
        metaDesc ||
        html
          .replace(/<[^>]*>/g, " ")
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 1000);
    }

    const cleanDesc = description
      .replace(/<[^>]*>/g, "")
      .replace(/&nbsp;/g, " ")
      .trim();
    if (!jobTitle || !companyName || !cleanDesc) {
      throw new Error(
        "Failed to extract minimum job details (title, company, description) from URL.",
      );
    }

    // Extract structured JD using existing AI Parser (if applicable and description is robust)
    let structuredJD;
    try {
      if (cleanDesc.length > 50) {
        structuredJD = await parseJD(cleanDesc);
      }
    } catch (e) {
      console.warn("AI structured parse failed during URL ingestion:", e);
    }

    const input: IJobIngestionInput = {
      sourceType: "public_job_page",
      sourceName: "Public URL Ingest",
      sourceUrl: urlStr,
      applyUrl,
      companyName,
      jobTitle,
      location,
      employmentType,
      postedDate,
      description: cleanDesc,
      rawHtmlSnapshot: html,
      structuredJD,
    };

    return this.ingestJob(input);
  }
}
