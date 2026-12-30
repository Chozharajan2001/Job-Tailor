import cron from "node-cron";
import { runEmailDigest } from "../services/email-digest.service.js";

/**
 * Email digest scheduler (#6), following the stale-cleanup job pattern:
 * daily-frequency users at 09:00 daily, weekly-frequency users at 09:00
 * on Mondays. Overlap-guarded so a slow run never stacks.
 */
let isRunning = false;
let scheduled = false;

export async function runEmailDigestJob(
  frequency: "daily" | "weekly",
): Promise<void> {
  if (isRunning) {
    console.log("EmailDigest: already running - skipping this trigger");
    return;
  }
  isRunning = true;
  try {
    const summary = await runEmailDigest({ frequency });
    console.log(
      `EmailDigest (${frequency}): considered=${summary.considered} sent=${summary.sent} skipped=${summary.skipped} jobs=${summary.jobsSent}`,
    );
  } finally {
    isRunning = false;
  }
}

export function startEmailDigestScheduler(): void {
  if (scheduled) return;
  scheduled = true;

  cron.schedule("0 9 * * *", () => {
    runEmailDigestJob("daily").catch((err) =>
      console.error("EmailDigest: scheduled daily run crashed:", err),
    );
  });
  cron.schedule("0 9 * * 1", () => {
    runEmailDigestJob("weekly").catch((err) =>
      console.error("EmailDigest: scheduled weekly run crashed:", err),
    );
  });

  console.log(
    "EmailDigest: scheduled daily 09:00 (daily) and Mondays 09:00 (weekly)",
  );
}
