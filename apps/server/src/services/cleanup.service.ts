import type { Types } from "mongoose";
import { CanonicalJob } from "../models/CanonicalJob.model.js";
import { SourceRegistry } from "../models/SourceRegistry.model.js";
import { safeFetchText } from "../utils/url-guard.js";
import { URL } from "url";

export class CleanupService {
  /**
   * Decays trust score for a source by a given amount.
   */
  static async decaySourceTrust(sourceId: any, amount: number): Promise<void> {
    if (!sourceId) return;
    try {
      const source = await SourceRegistry.findById(sourceId);
      if (source) {
        const newScore = Math.max(0, source.trustScore - amount);
        source.trustScore = parseFloat(newScore.toFixed(4));
        await source.save();
        console.log(
          `📉 TrustDecay: Source "${source.name}" trust score decayed by ${amount} to ${source.trustScore}`,
        );
      }
    } catch (err) {
      console.error(
        `⚠️ TrustDecay: Failed to decay trust for source ${sourceId}:`,
        err,
      );
    }
  }

  /**
   * Boosts trust score for a source by a given amount.
   */
  static async boostSourceTrust(sourceId: any, amount: number): Promise<void> {
    if (!sourceId) return;
    try {
      const source = await SourceRegistry.findById(sourceId);
      if (source) {
        const newScore = Math.min(1.0, source.trustScore + amount);
        source.trustScore = parseFloat(newScore.toFixed(4));
        await source.save();
        console.log(
          `📈 TrustBoost: Source "${source.name}" trust score boosted by ${amount} to ${source.trustScore}`,
        );
      }
    } catch (err) {
      console.error(
        `⚠️ TrustBoost: Failed to boost trust for source ${sourceId}:`,
        err,
      );
    }
  }

  /**
   * Marks jobs as inactive (isActive = false, expiredAt = now) if they have not been seen
   * since the threshold duration. Also checks active job URLs to verify link health.
   * Returns the count of deactivated jobs.
   */
  static async cleanupStaleJobs(thresholdDays: number = 30): Promise<number> {
    const cutoffDate = new Date(
      Date.now() - thresholdDays * 24 * 60 * 60 * 1000,
    );

    // 1. Simple time-based stale cutoff
    const result = await CanonicalJob.updateMany(
      {
        lastSeenAt: { $lt: cutoffDate },
        isActive: true,
      },
      {
        $set: {
          isActive: false,
          expiredAt: new Date(),
          verificationState: "failed",
          verificationError: "Time-based stale cutoff",
        },
      },
    );

    let deactivatedCount = result.modifiedCount;

    // 2. Asynchronous link health verification for active jobs older than thresholdDays / 2 (default 15 days)
    const linkCheckCutoff = new Date(
      Date.now() - Math.floor(thresholdDays / 2) * 24 * 60 * 60 * 1000,
    );
    const activeJobsToCheck = await CanonicalJob.find({
      isActive: true,
      lastSeenAt: { $lt: linkCheckCutoff },
      $or: [
        { applyUrl: { $exists: true, $ne: "" } },
        { sourceUrl: { $exists: true, $ne: "" } },
      ],
    }).exec();

    // AUD-53: trust adjustments are accumulated per source during the
    // (necessarily sequential, rate-courteous) link-check loop and
    // applied ONCE per source at the end, instead of a findById+save
    // per job re-fetching the same source repeatedly. We record the
    // ordered signed amounts (not a net delta): replaying them in
    // order through the same clamp+round-to-4dp each step replicates
    // decaySourceTrust/boostSourceTrust exactly, whereas netting
    // first would change the result when intermediate steps saturate
    // at 0 or 1 (e.g. 0.99 +0.01 +0.01 -0.05 sequential = 0.95, but
    // net -0.03 applied once = 0.96).
    const trustDeltasBySource = new Map<
      string,
      { sourceId: Types.ObjectId; deltas: number[] }
    >();
    const recordTrustDelta = (
      sourceId: Types.ObjectId | undefined,
      delta: number,
    ): void => {
      if (!sourceId) return; // decay/boost helpers no-op on falsy ids
      const key = String(sourceId);
      const entry = trustDeltasBySource.get(key) ?? { sourceId, deltas: [] };
      entry.deltas.push(delta);
      trustDeltasBySource.set(key, entry);
    };

    if (activeJobsToCheck.length > 0) {
      for (const job of activeJobsToCheck) {
        const urlStr = job.applyUrl || job.sourceUrl;
        if (
          !urlStr ||
          urlStr.startsWith("local://") ||
          urlStr.startsWith("http://127.0.0.1")
        ) {
          continue;
        }

        // Introduce a small 200ms delay to prevent target server rate-limiting
        await new Promise((resolve) => setTimeout(resolve, 200));

        try {
          // Perform lightweight SSRF-guarded request to check URL status
          // (scheme/private-IP validation, timeout, redirect re-validation)
          const { status, finalUrl } = await safeFetchText(urlStr, {
            allowNonOk: true,
            skipBody: true,
          });

          let shouldDeactivate = false;
          let deactivationReason = "";

          if (status === 404) {
            shouldDeactivate = true;
            deactivationReason = "HTTP 404";
            console.log(
              `🔗 LinkVerifier: Job "${job.jobTitle}" URL returned 404. Deactivating.`,
            );
          } else {
            // Check for homepage redirects (expired listings redirecting back to search portals)
            if (finalUrl && finalUrl !== urlStr) {
              try {
                const origParsed = new URL(urlStr);
                const finalParsed = new URL(finalUrl);
                if (
                  origParsed.pathname.length > 2 &&
                  (finalParsed.pathname === "/" || finalParsed.pathname === "")
                ) {
                  shouldDeactivate = true;
                  deactivationReason = "Homepage Redirect";
                  console.log(
                    `🔗 LinkVerifier: Job "${job.jobTitle}" redirected to homepage: "${finalUrl}". Deactivating.`,
                  );
                }
              } catch (e) {
                // Ignore URL parse error
              }
            }
          }

          if (shouldDeactivate) {
            job.isActive = false;
            job.expiredAt = new Date();
            job.verificationState = "failed";
            job.verificationAttempts += 1;
            job.lastVerifiedAt = new Date();
            job.verificationError = deactivationReason;
            await job.save();
            deactivatedCount++;

            // Decay trust score by 0.05 (applied once per source below)
            recordTrustDelta(job.sourceId, -0.05);
          } else {
            // Link is verified successfully
            job.verificationState = "verified";
            job.verificationAttempts = 0;
            job.lastVerifiedAt = new Date();
            job.verificationError = undefined;
            await job.save();

            // Boost trust score by 0.01 (trust recovery; applied below)
            recordTrustDelta(job.sourceId, 0.01);
          }
        } catch (err: any) {
          console.warn(
            `⚠️ LinkVerifier: Non-fatal ping check error for "${urlStr}" (Job: "${job.jobTitle}"):`,
            err,
          );

          job.verificationAttempts += 1;
          job.lastVerifiedAt = new Date();
          job.verificationError = err.message || String(err);

          if (job.verificationAttempts >= 3) {
            job.isActive = false;
            job.expiredAt = new Date();
            job.verificationState = "failed";
            deactivatedCount++;
            await job.save();

            // Decay trust score by 0.02 due to persistent network errors
            // (applied once per source below)
            recordTrustDelta(job.sourceId, -0.02);
          } else {
            await job.save();
          }
        }
      }
    }

    // AUD-53: apply the accumulated trust deltas once per source.
    // Replay each source's deltas in encounter order, clamping and
    // rounding to 4dp after every step exactly as
    // decaySourceTrust/boostSourceTrust did per call, then save once.
    // Per-source failures are logged and swallowed, matching the
    // helpers' contract (a trust hiccup never fails the sweep).
    for (const { sourceId, deltas } of trustDeltasBySource.values()) {
      try {
        const source = await SourceRegistry.findById(sourceId);
        if (!source) continue;
        let score = source.trustScore;
        for (const delta of deltas) {
          score =
            delta < 0
              ? parseFloat(Math.max(0, score + delta).toFixed(4))
              : parseFloat(Math.min(1.0, score + delta).toFixed(4));
        }
        source.trustScore = score;
        await source.save();
        console.log(
          `TrustUpdate: Source "${source.name}" trust score after ${deltas.length} link-check adjustment(s) is ${source.trustScore}`,
        );
      } catch (err) {
        console.error(
          `TrustUpdate: Failed to apply trust adjustments for source ${String(sourceId)}:`,
          err,
        );
      }
    }

    return deactivatedCount;
  }
}
