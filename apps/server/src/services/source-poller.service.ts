import {
  SourceRegistry,
  type ISourceRegistryDocument,
} from "../models/SourceRegistry.model.js";
import { CanonicalJob } from "../models/CanonicalJob.model.js";
import { IngestionService } from "./ingestion.service.js";
import { DeduplicationService } from "./deduplication.service.js";
import type { CanonicalJobInput } from "./source-connectors/types.js";
import { CleanupService } from "./cleanup.service.js";
import { getConnector } from "./source-connectors/index.js";
import { runWithConcurrency } from "./source-poller.util.js";
import { logger } from "../utils/logger.js";

export interface PollResult {
  sourceId: string;
  fetched: number;
  created: number;
  duplicates: number;
  failed: number;
  error?: string;
}

export interface PollSummary {
  due: number;
  polled: number;
  results: PollResult[];
}

/** Consecutive-failure count after which we auto-disable a source. */
const CIRCUIT_BREAKER_THRESHOLD = 5;
/** How many sources to poll concurrently per batch. */
const POLL_CONCURRENCY = 5;

function emptyResult(sourceId: string): PollResult {
  return { sourceId, fetched: 0, created: 0, duplicates: 0, failed: 0 };
}

/**
 * Poll one SourceRegistry row: fetch its current job list, run each
 * through the ingestion pipeline (dedup happens inside ingestJob), and
 * update trust + error counters based on the outcome.
 */
export async function pollSource(sourceId: string): Promise<PollResult> {
  const src = (await SourceRegistry.findById(
    sourceId,
  ).lean()) as ISourceRegistryDocument | null;
  if (!src || !src.connectorType) {
    return {
      ...emptyResult(sourceId),
      error: "source not found or not a connector row",
    };
  }

  const connector = getConnector(src.connectorType);

  try {
    const raws = await connector.fetchJobs(src.companyId ?? "_");
    let created = 0;
    let duplicates = 0;
    let failed = 0;

    // AUD-25b: resolve created/duplicate counting for the whole poll with
    // ONE batched query instead of a CanonicalJob.findOne per posting
    // (ingestJob still re-dedupes authoritatively inside the pipeline).
    // Keys are built exactly as ingestion builds them: ingestion trims
    // companyName/jobTitle and falls back to location "remote" when the
    // trimmed location is empty, then generateDedupeKey lowercases and
    // strips non-alphanumerics -- the trim/fallback below mirrors that,
    // and generateDedupeKey itself is the shared implementation.
    interface PreparedPosting {
      raw: (typeof raws)[number];
      input: CanonicalJobInput;
      dedupeKey: string | null;
    }
    const prepared: PreparedPosting[] = [];
    for (const raw of raws) {
      try {
        const input = connector.toCanonicalJob(raw, src.name);
        const dedupeKey =
          typeof input.companyName === "string" &&
          typeof input.title === "string"
            ? DeduplicationService.generateDedupeKey(
                input.companyName.trim(),
                input.title.trim(),
                input.location?.trim() || "remote",
              )
            : null;
        prepared.push({ raw, input, dedupeKey });
      } catch (err) {
        failed++;
        logger.warn(
          { sourceId, url: raw.url, err },
          "connector posting rejected by ingestion; it was dropped",
        );
      }
    }

    const knownKeys = new Set<string>();
    const knownUrls = new Set<string>();
    if (prepared.length > 0) {
      const keys = prepared
        .map((posting) => posting.dedupeKey)
        .filter((key): key is string => key !== null);
      const urls = prepared
        .map((posting) => posting.input.sourceUrl)
        .filter((url): url is string => typeof url === "string" && url !== "");
      if (keys.length > 0 || urls.length > 0) {
        const existingJobs = await CanonicalJob.find({
          $or: [
            { dedupeKey: { $in: keys } },
            { applyUrl: { $in: urls } },
            { sourceUrl: { $in: urls } },
          ],
        })
          .select("dedupeKey applyUrl sourceUrl")
          .lean()
          .exec();
        for (const existing of existingJobs) {
          if (existing.dedupeKey) knownKeys.add(existing.dedupeKey);
          if (existing.applyUrl) knownUrls.add(existing.applyUrl);
          if (existing.sourceUrl) knownUrls.add(existing.sourceUrl);
        }
      }
    }

    for (const { raw, input, dedupeKey } of prepared) {
      try {
        const url = input.sourceUrl;
        const isDuplicate =
          (dedupeKey !== null && knownKeys.has(dedupeKey)) ||
          (typeof url === "string" && knownUrls.has(url));
        await IngestionService.ingestJob({
          sourceType: "api_connector",
          sourceName: src.name,
          sourceId: String(src._id),
          companyName: input.companyName,
          jobTitle: input.title,
          location: input.location,
          description: input.jdRawText,
          sourceUrl: input.sourceUrl,
          applyUrl: input.sourceUrl,
          employmentType: input.employmentType,
          postedDate: input.publishedAt,
          salaryRange: input.salaryRange,
        });
        // Record successful ingests so a repeated posting later in the
        // SAME poll counts as a duplicate (the old per-job findOne saw
        // the row the earlier iteration had just created). Failed
        // ingests are not recorded, so a later copy is retried/counted
        // exactly as before.
        if (dedupeKey !== null) knownKeys.add(dedupeKey);
        if (typeof url === "string" && url !== "") knownUrls.add(url);
        if (isDuplicate) duplicates++;
        else created++;
      } catch (err) {
        failed++;
        logger.warn(
          { sourceId, url: raw.url, err },
          "connector posting rejected by ingestion; it was dropped",
        );
      }
    }

    // H3 companion guard (2026-09-27): a poll that fetched jobs but ingested
    // none is NOT a healthy success — this is exactly how the content-less
    // Greenhouse list payloads presented. Count it as a source failure so
    // the breaker, trust decay, and dashboard stop lying.
    if (raws.length > 0 && created === 0 && duplicates === 0) {
      const softError = `poll fetched ${raws.length} jobs but ingested 0 (${failed} failed)`;
      await SourceRegistry.updateOne(
        { _id: sourceId },
        {
          $set: { lastPolledAt: new Date(), lastError: softError },
          $inc: { errorCount: 1 },
        },
      );
      await CleanupService.decaySourceTrust(sourceId, 0.05);
      await SourceRegistry.updateOne(
        { _id: sourceId, errorCount: { $gte: CIRCUIT_BREAKER_THRESHOLD } },
        { $set: { isEnabled: false } },
      );
      return {
        sourceId,
        fetched: raws.length,
        created,
        duplicates,
        failed,
        error: softError,
      };
    }

    await SourceRegistry.updateOne(
      { _id: sourceId },
      {
        $set: {
          lastPolledAt: new Date(),
          errorCount: 0,
          lastError: undefined,
        },
      },
    );
    await CleanupService.boostSourceTrust(sourceId, 0.01);

    return {
      sourceId,
      fetched: raws.length,
      created,
      duplicates,
      failed,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await SourceRegistry.updateOne(
      { _id: sourceId },
      {
        $inc: { errorCount: 1 },
        $set: { lastError: message, lastPolledAt: new Date() },
      },
    );
    await CleanupService.decaySourceTrust(sourceId, 0.05);
    await SourceRegistry.updateOne(
      { _id: sourceId, errorCount: { $gte: CIRCUIT_BREAKER_THRESHOLD } },
      { $set: { isEnabled: false } },
    );
    return { ...emptyResult(sourceId), error: message };
  }
}

/**
 * Poll every enabled connector source whose crawl frequency window has
 * elapsed. Uses in-memory filtering rather than a Mongo time-arithmetic
 * query — the collection is small enough (dozens of rows, not millions)
 * that this is simpler than a $expr match.
 */
export interface PollRunState {
  running: boolean;
  startedAt: string | null;
  finishedAt: string | null;
  summary: PollSummary | null;
  lastError: string | null;
}

let pollState: PollRunState = {
  running: false,
  startedAt: null,
  finishedAt: null,
  summary: null,
  lastError: null,
};
let currentRun: Promise<PollSummary | null> | null = null;

export function getPollState(): PollRunState {
  return { ...pollState };
}

/**
 * Start a poll cycle without holding the HTTP request open (#21):
 * at 200+ sources a cycle can run for minutes, longer than proxy
 * timeouts. Returns started=false when a run is already in flight;
 * progress/completion is read via getPollState (GET /admin/poll-status).
 * The run promise never rejects (errors land in lastError).
 */
export function startPollDueSources(): {
  started: boolean;
  state: PollRunState;
} {
  if (currentRun) return { started: false, state: getPollState() };
  pollState = {
    running: true,
    startedAt: new Date().toISOString(),
    finishedAt: null,
    summary: null,
    lastError: null,
  };
  currentRun = (async () => {
    try {
      const summary = await pollDueSources();
      pollState = {
        running: false,
        startedAt: pollState.startedAt,
        finishedAt: new Date().toISOString(),
        summary,
        lastError: null,
      };
      return summary;
    } catch (err) {
      pollState = {
        running: false,
        startedAt: pollState.startedAt,
        finishedAt: new Date().toISOString(),
        summary: null,
        lastError: err instanceof Error ? err.message : String(err),
      };
      return null;
    } finally {
      currentRun = null;
    }
  })();
  return { started: true, state: getPollState() };
}

export async function pollDueSources(): Promise<PollSummary> {
  const now = Date.now();
  const sources = await SourceRegistry.find({
    isEnabled: true,
    connectorType: { $ne: null },
  }).lean();

  const due = sources.filter((s) => {
    const last = s.lastPolledAt?.getTime() ?? 0;
    const freq = s.crawlFrequency || 360;
    return (now - last) / 60000 >= freq;
  });

  const results = await runWithConcurrency(due, POLL_CONCURRENCY, (s) =>
    pollSource(String(s._id)),
  );

  return {
    due: due.length,
    polled: results.length,
    results,
  };
}
