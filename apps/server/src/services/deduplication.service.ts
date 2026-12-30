import {
  CanonicalJob,
  ICanonicalJobDocument,
} from "../models/CanonicalJob.model.js";
import crypto from "crypto";

export class DeduplicationService {
  /**
   * Normalize text to slug-like format for exact matching (remove spaces, special characters, lowercase)
   */
  static normalizeString(str: string): string {
    return str
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "")
      .trim();
  }

  /**
   * Generate canonical dedupe key for company name + job title + location
   */
  static generateDedupeKey(
    companyName: string,
    jobTitle: string,
    location: string,
  ): string {
    const comp = this.normalizeString(companyName);
    const title = this.normalizeString(jobTitle);
    const loc = this.normalizeString(location || "remote");
    return `${comp}_${title}_${loc}`;
  }

  /**
   * Generate a normalized hash of description text
   */
  static generateDescriptionHash(description: string): string {
    // Strip HTML tag markup if present, lowercase, strip whitespace
    const cleanText = description
      .replace(/<[^>]*>/g, "")
      .toLowerCase()
      .replace(/\s+/g, "")
      .slice(0, 1000); // hash first 1000 clean chars to avoid minor trailing changes
    return crypto.createHash("sha256").update(cleanText).digest("hex");
  }

  /**
   * Find duplicate canonical job using L1/L2/L3 layered checks
   */
  static async findDuplicate(
    applyUrl?: string,
    dedupeKey?: string,
    descriptionHash?: string,
  ): Promise<ICanonicalJobDocument | null> {
    // Layer 1: Exact URL match (checked on applyUrl or sourceUrl, ignoring query params & trailing slash)
    if (applyUrl) {
      const urlRegex = buildDedupeUrlRegex(applyUrl);
      const duplicateByUrl = await CanonicalJob.findOne({
        $or: [
          { applyUrl: { $regex: urlRegex } },
          { sourceUrl: { $regex: urlRegex } },
        ],
        isActive: true,
      });
      if (duplicateByUrl) return duplicateByUrl;
    }

    // Layer 2: Exact normalized companyName + jobTitle + location key match
    if (dedupeKey) {
      const duplicateByKey = await CanonicalJob.findOne({
        dedupeKey,
        isActive: true,
      });
      if (duplicateByKey) return duplicateByKey;
    }

    // Layer 3: Normalized description text hash match
    if (descriptionHash) {
      const duplicateByHash = await CanonicalJob.findOne({
        descriptionHash,
        isActive: true,
      });
      if (duplicateByHash) return duplicateByHash;
    }

    return null;
  }
}

/**
 * Canonical form for dedupe URL comparison (#12 residuals): lowercase,
 * fragment and query stripped, one trailing slash removed. Falls back
 * to textual stripping for unparseable inputs.
 */
export function normalizeJobUrl(url: string): string {
  try {
    const parsed = new URL(url);
    parsed.hash = "";
    parsed.search = "";
    let normalized = parsed.toString().toLowerCase();
    if (normalized.endsWith("/")) normalized = normalized.slice(0, -1);
    return normalized;
  } catch {
    return url.toLowerCase().split("#")[0].split("?")[0].replace(/\/$/, "");
  }
}

/**
 * Anchored dedupe regex for a job URL: matches the stored URL only at
 * a path boundary (end, or a suffix starting with '/', '?' or '#') so
 * /jobs/1 matches /jobs/1/apply but never prefix-matches /jobs/12.
 * Stored URLs may carry a trailing slash and/or query string.
 */
export function buildDedupeUrlRegex(url: string): RegExp {
  return new RegExp(`^${escapeRegExp(normalizeJobUrl(url))}(?:[/?#].*)?$`, "i");
}

function escapeRegExp(string: string): string {
  return string.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
