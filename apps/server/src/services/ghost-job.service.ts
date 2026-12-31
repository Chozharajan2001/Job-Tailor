import { CanonicalJob } from "../models/CanonicalJob.model.js";

export interface GhostJobInput {
  jobTitle: string;
  description?: string;
  location?: string;
  employmentType?: "full-time" | "part-time" | "contract" | "internship";
  postedDate?: Date;
  firstSeenAt: Date;
  lastSeenAt: Date;
  descriptionHashChanges?: number;
  userGhostVerdict?: "real" | "ghost";
}

export interface GhostContext {
  sameRoleCount: number;
  now: Date;
}

export interface GhostVerdict {
  risk: number;
  reasons: string[];
}

const DAY_MS = 24 * 60 * 60 * 1000;
const SPAN_THRESHOLD_DAYS = 60;
const SHORT_SPAN_THRESHOLD_DAYS = 45;

const WEIGHTS = {
  span: 0.45,
  repost: 0.3,
  evergreen: 0.15,
  unchanged: 0.1,
};

const EVERGREEN =
  /always hiring|ongoing pipeline|rolling|we review continuously|year[- ]round/i;

/**
 * Advisory staleness estimate. Deterministic, computed from stored fields
 * only: no fetches and no LLM, so the poll-time cost invariant holds.
 * It cannot prove a listing is fake - see TODO_PLAN #16 honest limits.
 *
 * Two calibration rules from the 2026-09-30 baseline measurement:
 * - the span anchor is postedDate ?? firstSeenAt: firstSeenAt is the first
 *   sighting time, which is "today" for everything on a fresh index, while
 *   postedDate carries the provider's real listing age;
 * - the unchanged signal requires an actual re-sighting (lastSeenAt after
 *   firstSeenAt): on first sighting the change counter is 0 because there
 *   is no history yet, not because the text never changed.
 */
export function scoreGhostSignals(
  job: GhostJobInput,
  ctx: GhostContext,
): GhostVerdict {
  if (job.userGhostVerdict === "real") {
    return { risk: 0, reasons: ["you marked this as still hiring"] };
  }

  const reasons: string[] = [];
  const threshold =
    job.employmentType === "contract" || job.employmentType === "internship"
      ? SHORT_SPAN_THRESHOLD_DAYS
      : SPAN_THRESHOLD_DAYS;

  const anchor = job.postedDate ?? job.firstSeenAt;
  const spanDays = Math.max(
    0,
    (ctx.now.getTime() - new Date(anchor).getTime()) / DAY_MS,
  );
  const span = Math.min(1, spanDays / threshold);

  const repost = ctx.sameRoleCount >= 3 ? 1 : ctx.sameRoleCount === 2 ? 0.5 : 0;

  const evergreenHit = EVERGREEN.test(
    `${job.jobTitle} ${job.description ?? ""}`,
  );

  const resighted =
    new Date(job.lastSeenAt).getTime() > new Date(job.firstSeenAt).getTime();
  const unchanged =
    resighted &&
    spanDays >= threshold &&
    (job.descriptionHashChanges ?? 0) === 0;

  if (spanDays >= threshold) {
    reasons.push(`listed ${Math.round(spanDays)} days`);
  }
  if (ctx.sameRoleCount >= 2) {
    reasons.push(`reposted ${ctx.sameRoleCount} times`);
  }
  if (evergreenHit) {
    reasons.push("evergreen posting copy");
  }
  if (unchanged) {
    reasons.push("text unchanged");
  }

  const raw =
    WEIGHTS.span * span +
    WEIGHTS.repost * repost +
    WEIGHTS.evergreen * (evergreenHit ? 1 : 0) +
    WEIGHTS.unchanged * (unchanged ? 1 : 0);

  return {
    risk: Math.min(1, Math.max(0, Number(raw.toFixed(4)))),
    reasons,
  };
}

/**
 * Score every live listing in one pass. Reads only what is already stored,
 * so cost is one indexed scan plus one aggregation per run. Called from the
 * daily stale-cleanup sweep after the link check, never from a request.
 */
export async function applyGhostScoring(): Promise<{ evaluated: number }> {
  // AUD-53: the listing scan and the same-role aggregation are
  // independent reads of the same snapshot predicate, so they run in
  // parallel. Residual: the find is still all-active-listings in one
  // query (chunking by limit/skip would be unsafe here because the
  // bulkWrite below mutates rows between pages, shifting offsets);
  // the write side is batched instead (select intentionally unchanged).
  const [jobs, grouped] = await Promise.all([
    CanonicalJob.find({ isActive: true }).select(
      "companyName jobTitle location employmentType postedDate firstSeenAt lastSeenAt descriptionHashChanges userGhostVerdict description",
    ),
    CanonicalJob.aggregate<{
      _id: { c: string; t: string; l: string };
      n: number;
    }>([
      { $match: { isActive: true } },
      {
        $group: {
          _id: { c: "$companyName", t: "$jobTitle", l: "$location" },
          n: { $sum: 1 },
        },
      },
    ]),
  ]);
  const counts = new Map<string, number>();
  for (const row of grouped) {
    counts.set(`${row._id.c}|${row._id.t}|${row._id.l}`, row.n);
  }

  const now = new Date();
  // AUD-53: collect the verdict writes and flush them as ONE
  // bulkWrite instead of an awaited save() per listing. Only the
  // three ghost fields the per-job save wrote are set; _id filters
  // make each op target exactly its own listing.
  const updates: Array<{
    updateOne: {
      filter: { _id: (typeof jobs)[number]["_id"] };
      update: {
        $set: {
          ghostRisk: number;
          ghostReasons: string[];
          ghostEvaluatedAt: Date;
        };
      };
    };
  }> = [];
  for (const job of jobs) {
    const verdict = scoreGhostSignals(job, {
      sameRoleCount:
        counts.get(`${job.companyName}|${job.jobTitle}|${job.location}`) ?? 1,
      now,
    });
    if (
      job.ghostRisk === verdict.risk &&
      job.ghostEvaluatedAt &&
      now.getTime() - job.ghostEvaluatedAt.getTime() < 6 * 60 * 60 * 1000
    ) {
      continue; // already scored this cycle with the same answer
    }
    updates.push({
      updateOne: {
        filter: { _id: job._id },
        update: {
          $set: {
            ghostRisk: verdict.risk,
            ghostReasons: verdict.reasons,
            ghostEvaluatedAt: now,
          },
        },
      },
    });
  }
  if (updates.length > 0) {
    await CanonicalJob.bulkWrite(updates);
  }

  return { evaluated: updates.length };
}
