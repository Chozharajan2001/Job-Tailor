import { Job, IJob } from "../models/Job.model.js";
import type { ApplicationDraft } from "./application-draft.types.js";

/**
 * Idempotent job resolution for extension-detected applications.
 *
 *   1. Primary — exact `jobLink` match for this user → reuse
 *   2. Secondary — same company + jobTitle within the last 60 days → reuse
 *      and log a warning so the user can inspect why the URL didn't match
 *      (extension users often re-visit the same role from a slightly
 *      different URL)
 *   3. Fallback — create a fresh Job with `jobLink = draft.sourceUrl`
 *
 * No new Job fields are introduced. Provenance ("via browser extension")
 * belongs on the Application's timeline event, not on the Job schema.
 *
 * AUD-32: the fallback create races parallel reports for the same posting.
 * The per-user unique {userId, jobLink} index (Job.model) is the arbiter:
 * the loser catches E11000 and re-reads the winner (by URL, then by
 * company+title) instead of erroring or minting a duplicate Job.
 */
export async function findOrCreateJob(
  userId: string,
  draft: ApplicationDraft,
): Promise<{ job: IJob; created: boolean }> {
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    const byUrl = await Job.findOne({ userId, jobLink: draft.sourceUrl });
    if (byUrl) return { job: byUrl, created: false };

    const byTitle = await findByCompanyTitle(userId, draft);
    if (byTitle) return { job: byTitle, created: false };

    try {
      const created = await Job.create({
        userId,
        companyName: draft.companyName,
        jobTitle: draft.jobTitle,
        jdRawText: draft.jdRawText,
        jobLink: draft.sourceUrl,
      });
      return { job: created, created: true };
    } catch (err) {
      // AUD-32: a parallel report inserted the same (userId, jobLink)
      // between our finds and create. Loop and re-read the winner above
      // (URL first, then company+title) rather than surfacing E11000.
      if ((err as { code?: number })?.code === 11000 && attempt < 4) {
        continue;
      }
      throw err;
    }
  }
  // Unreachable: every iteration returns or throws, except a non-final
  // E11000 which continues; the final attempt throws instead.
  throw new Error("findOrCreateJob: exhausted create retries");
}

async function findByCompanyTitle(
  userId: string,
  draft: ApplicationDraft,
): Promise<IJob | null> {
  const cutoff = new Date(Date.now() - 60 * 24 * 60 * 60 * 1000);
  const byTitle = await Job.findOne({
    userId,
    companyName: {
      $regex: new RegExp(`^${escapeRegex(draft.companyName)}$`, "i"),
    },
    jobTitle: { $regex: new RegExp(`^${escapeRegex(draft.jobTitle)}$`, "i") },
    createdAt: { $gte: cutoff },
  });
  if (byTitle) {
    console.warn(
      `job-upsert: matched existing Job ${byTitle._id} by company+title (not URL). ` +
        `Draft URL ${draft.sourceUrl} differs from stored jobLink ${byTitle.jobLink}.`,
    );
  }
  return byTitle;
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
