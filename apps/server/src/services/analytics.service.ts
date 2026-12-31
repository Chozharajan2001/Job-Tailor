import mongoose from "mongoose";
import { SearchQueryLog } from "../models/SearchQueryLog.model.js";
import { JobInteractionLog } from "../models/JobInteractionLog.model.js";
import { CanonicalJob } from "../models/CanonicalJob.model.js";
import { SourceRegistry } from "../models/SourceRegistry.model.js";
import { CleanupService } from "./cleanup.service.js";
import { User } from "../models/User.model.js";

/** Distinct non-admin users whose same-type flag deactivates a job (AUD-03). */
export const FLAG_QUORUM = 3;

export class AnalyticsService {
  /**
   * Logs a search query event.
   */
  static async logSearchQuery(
    userId: string,
    query: string,
    filters: Record<string, any>,
    resultsCount: number,
  ): Promise<void> {
    try {
      await SearchQueryLog.create({
        userId: new mongoose.Types.ObjectId(userId),
        query: query ? query.trim() : "",
        filters,
        resultsCount,
        clickedJobIds: [],
      });
    } catch (err) {
      console.error("⚠️ AnalyticsService: Failed to log search query:", err);
    }
  }

  /**
   * Logs a user interaction with a canonical job. Errors propagate
   * (AUD-37): a malformed id or a DB failure throws for the caller to
   * map (400/500) instead of being swallowed as success. The only
   * internal no-op is a racing dedup duplicate (11000) below.
   * If interactionType is flag_expired or flag_spam, updates the job state
   * and decays the trust score of the source.
   */
  static async logInteraction(
    userId: string,
    canonicalJobId: string,
    interactionType:
      | "click"
      | "import"
      | "flag_expired"
      | "flag_spam"
      | "dismiss"
      | "still_hiring",
    feedbackComment?: string,
  ): Promise<void> {
    const jobIdObj = new mongoose.Types.ObjectId(canonicalJobId);

    // Dedup trust-affecting assertions (#12 residuals): one flag or
    // still-hiring verdict per user per job carries the signal;
    // repeats only re-decay source trust. Clicks/imports are volume
    // analytics and always log.
    if (
      interactionType === "flag_expired" ||
      interactionType === "flag_spam" ||
      interactionType === "still_hiring"
    ) {
      const existing = await JobInteractionLog.findOne({
        userId: new mongoose.Types.ObjectId(userId),
        canonicalJobId: jobIdObj,
        interactionType,
      });
      if (existing) return;
    }

    // Save log entry. The partial unique index (AUD-03) makes a
    // racing duplicate a 11000 instead of a second counted flag.
    try {
      await JobInteractionLog.create({
        userId: new mongoose.Types.ObjectId(userId),
        canonicalJobId: jobIdObj,
        interactionType,
        feedbackComment,
      });
    } catch (err) {
      if ((err as { code?: number })?.code === 11000) return;
      throw err;
    }

    // Handle flagging impacts (AUD-03/AUD-04, audit 2026-12-31).
    // A single non-admin flag is only a signal in the log: the global
    // row deactivates (and the source trust decays) once FLAG_QUORUM
    // distinct users flag the same way, or immediately for an admin.
    // still_hiring is per-user evidence in the log only — it must
    // never whitewash the shared ghostRisk for every other user.
    if (interactionType === "flag_expired" || interactionType === "flag_spam") {
      const flagCount = await JobInteractionLog.countDocuments({
        canonicalJobId: jobIdObj,
        interactionType,
      });
      const actor = await User.findById(userId).select("role").lean();
      const quorumMet = actor?.role === "admin" || flagCount >= FLAG_QUORUM;
      if (quorumMet) {
        const job = await CanonicalJob.findById(jobIdObj);
        const targetState =
          interactionType === "flag_expired" ? "failed" : "suspicious";
        const alreadyApplied =
          job && !job.isActive && job.verificationState === targetState;
        if (job && !alreadyApplied) {
          job.verificationState = targetState;
          job.isActive = false;
          job.expiredAt = new Date();
          job.verificationError =
            feedbackComment ||
            (interactionType === "flag_expired"
              ? "Flagged as expired by users"
              : "Flagged as spam by users");
          await job.save();

          await CleanupService.decaySourceTrust(
            job.sourceId,
            interactionType === "flag_expired" ? 0.05 : 0.1,
          );
        }
      }
    }
  }

  /**
   * Aggregates search analytics metrics for the dashboard.
   */
  static async getAnalyticsDashboard(): Promise<any> {
    try {
      // AUD-53: total/top queries, verification breakdown, the source
      // list, and the click/import counts are all independent reads
      // (only the per-source aggregations below depend on `sources`),
      // so they fan out in one Promise.all instead of six sequential
      // awaits. No write ordering is involved, so results are identical.
      const [totalQueries, topQueries, rawStates, sources, clicks, imports] =
        await Promise.all([
          SearchQueryLog.countDocuments({}),
          SearchQueryLog.aggregate([
            { $match: { query: { $ne: "" } } },
            { $group: { _id: "$query", count: { $sum: 1 } } },
            { $sort: { count: -1 } },
            { $limit: 10 },
          ]),
          CanonicalJob.aggregate([
            { $group: { _id: "$verificationState", count: { $sum: 1 } } },
          ]),
          SourceRegistry.find({}).exec(),
          JobInteractionLog.countDocuments({ interactionType: "click" }),
          JobInteractionLog.countDocuments({ interactionType: "import" }),
        ]);

      const verificationStates = {
        unverified: 0,
        verified: 0,
        failed: 0,
        suspicious: 0,
      };

      rawStates.forEach((s) => {
        if (s._id in verificationStates) {
          verificationStates[s._id as keyof typeof verificationStates] =
            s.count;
        }
      });

      // 4. Source metrics and health details. Two grouped aggregations
      // for ALL sources (#21: per-source queries were 2N round-trips,
      // untenable at 200+ sources).
      const sourceIds = sources.map((s) => s._id);
      const [stateAgg, ghostAgg] = await Promise.all([
        CanonicalJob.aggregate([
          { $match: { sourceId: { $in: sourceIds } } },
          {
            $group: {
              _id: { sourceId: "$sourceId", state: "$verificationState" },
              count: { $sum: 1 },
            },
          },
        ]),
        CanonicalJob.aggregate([
          {
            $match: {
              sourceId: { $in: sourceIds },
              isActive: true,
              ghostRisk: { $gte: 0.6 },
            },
          },
          { $group: { _id: "$sourceId", count: { $sum: 1 } } },
        ]),
      ]);
      const statesBySource = new Map<string, Record<string, number>>();
      for (const row of stateAgg) {
        const key = String(row._id.sourceId);
        const current = statesBySource.get(key) ?? {
          unverified: 0,
          verified: 0,
          failed: 0,
          suspicious: 0,
        };
        if (row._id.state in current) {
          current[row._id.state as keyof typeof current] = row.count;
        }
        statesBySource.set(key, current);
      }
      const ghostBySource = new Map(
        ghostAgg.map((r) => [String(r._id), r.count as number]),
      );
      const sourceHealth = sources.map((src) => ({
        _id: src._id.toString(),
        name: src.name,
        baseUrl: src.baseUrl,
        trustScore: src.trustScore,
        ghostTagged: ghostBySource.get(String(src._id)) ?? 0,
        isEnabled: src.isEnabled,
        sourceType: src.sourceType,
        lastPolledAt: src.lastPolledAt ?? null,
        errorCount: src.errorCount ?? 0,
        lastError: src.lastError ?? null,
        states: statesBySource.get(String(src._id)) ?? {
          unverified: 0,
          verified: 0,
          failed: 0,
          suspicious: 0,
        },
      }));

      // 5. Click-Through Rate (CTR) approximation (clicks/imports were
      // counted in the Promise.all above - AUD-53)
      const ctr =
        totalQueries > 0 ? parseFloat((clicks / totalQueries).toFixed(4)) : 0;
      const importRate =
        totalQueries > 0 ? parseFloat((imports / totalQueries).toFixed(4)) : 0;

      return {
        totalQueries,
        clicks,
        imports,
        ctr,
        importRate,
        topQueries: topQueries.map((q) => ({ query: q._id, count: q.count })),
        verificationStates,
        sourceHealth,
      };
    } catch (err) {
      console.error(
        "⚠️ AnalyticsService: Failed to compile dashboard metrics:",
        err,
      );
      throw err;
    }
  }
}
