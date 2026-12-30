import cron from "node-cron";
import { rolloverSeasons } from "../services/gamification.service.js";

/**
 * Season rollover scheduler (#22), following the email-digest job
 * pattern: daily at 00:05 UTC to archive finished quarters. The rollover
 * itself is idempotent ($setOnInsert upserts), so daily runs after the
 * first are no-ops; the overlap guard keeps a slow run from stacking.
 */
let isRunning = false;
let scheduled = false;

export async function runGamificationRolloverJob(
  now: Date = new Date(),
): Promise<void> {
  if (isRunning) {
    console.log("GamificationRollover: already running - skipping");
    return;
  }
  isRunning = true;
  try {
    const summary = await rolloverSeasons(now);
    console.log(
      `GamificationRollover: archived=${summary.archived} seasons=${summary.seasons}`,
    );
  } finally {
    isRunning = false;
  }
}

export function startGamificationRolloverScheduler(): void {
  if (scheduled) return;
  scheduled = true;

  cron.schedule("5 0 * * *", () => {
    runGamificationRolloverJob().catch((err) =>
      console.error("GamificationRollover: scheduled run crashed:", err),
    );
  });

  console.log("GamificationRollover: scheduled daily 00:05 UTC");
}
