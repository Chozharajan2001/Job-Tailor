/**
 * Email Digest Service (#6).
 *
 * Builds each opted-in user's digest from the existing personalized feed
 * (profile skills + watches ranking, tracker exclusions, ghost demotion
 * already applied there), then applies digest-only rules on top:
 * ghost-risk hard skip (unless the canonical job carries a "real"
 * verdict), per-user sent-history dedup, and frequency due checks.
 * Sending goes through email.service; SMTP-unconfigured deployments skip
 * cleanly instead of erroring.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { User, type IEmailDigestPreferences } from "../models/User.model.js";
import { FeedService } from "./feed.service.js";
import { isEmailConfigured, sendEmailDigestHtml } from "./email.service.js";
import { config } from "../config/index.js";
import { escapeHtml } from "../utils/escape-html.js";

export const DIGEST_DAILY_LIMIT = 5;
export const DIGEST_WEEKLY_LIMIT = 10;
export const DIGEST_HISTORY_CAP = 200;
export const DIGEST_GHOST_SKIP_RISK = 0.6;

const DAY_MS = 24 * 60 * 60 * 1000;
// Tolerances so a daily 09:00 cron that ran slightly late/early still
// counts as "sent today" rather than double-sending.
const DAILY_INTERVAL_MS = 20 * 60 * 60 * 1000;
const WEEKLY_INTERVAL_MS = 6.5 * DAY_MS;
const UNSUBSCRIBE_TTL_MS = 30 * DAY_MS;
/** Users processed per batch in runEmailDigest (AUD-24). Per-user work is
 * independent (feed read + own mail send + own document save) and the SMTP
 * transporter is pooled (maxConnections 5), so small batches are safe. */
const DIGEST_CONCURRENCY = 5;

export interface DigestJobLike {
  _id: unknown;
  jobTitle?: string;
  companyName?: string;
  location?: string;
  postedDate?: Date | string;
  applyUrl?: string;
  sourceUrl?: string;
  ghostRisk?: number;
  userGhostVerdict?: string;
  structuredJD?: { seniorityLevel?: string };
  relevanceScore?: number;
  skillsMatchedCount?: number;
  isWatchMatch?: boolean;
}

export function isDigestDue(
  prefs: IEmailDigestPreferences | undefined | null,
  now: Date,
): boolean {
  if (!prefs?.enabled || prefs.frequency === "off") return false;
  if (!prefs.lastSent) return true;
  const elapsed = now.getTime() - new Date(prefs.lastSent).getTime();
  if (elapsed < 0) return false;
  return prefs.frequency === "weekly"
    ? elapsed >= WEEKLY_INTERVAL_MS
    : elapsed >= DAILY_INTERVAL_MS;
}

export function filterDigestCandidates<T extends DigestJobLike>(
  jobs: readonly T[],
  sentJobIds: ReadonlySet<string>,
  limit: number,
): T[] {
  const out: T[] = [];
  for (const job of jobs) {
    if (out.length >= limit) break;
    const id = String(job._id ?? "");
    if (!id || sentJobIds.has(id)) continue;
    const risk = typeof job.ghostRisk === "number" ? job.ghostRisk : 0;
    if (risk >= DIGEST_GHOST_SKIP_RISK && job.userGhostVerdict !== "real") {
      continue;
    }
    out.push(job);
  }
  return out;
}

function unsubscribeBaseUrl(): string {
  return config.publicApiUrl || config.email.frontendUrl;
}

export function buildUnsubscribeUrl(
  userId: string,
  now: Date = new Date(),
): string {
  return `${unsubscribeBaseUrl()}/api/v1/auth/me/email-digest/unsubscribe?token=${createUnsubscribeToken(userId, now)}`;
}

export function createUnsubscribeToken(
  userId: string,
  now: Date = new Date(),
): string {
  const payload = `${userId}.${now.getTime() + UNSUBSCRIBE_TTL_MS}`;
  const body = Buffer.from(payload, "utf8").toString("base64url");
  const sig = createHmac("sha256", config.jwt.secret)
    .update(payload)
    .digest("hex");
  return `${body}.${sig}`;
}

export function verifyUnsubscribeToken(
  token: string,
  now: Date = new Date(),
): string | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  let payload: string;
  try {
    payload = Buffer.from(body, "base64url").toString("utf8");
  } catch {
    return null;
  }
  const expected = createHmac("sha256", config.jwt.secret)
    .update(payload)
    .digest("hex");
  const sigBuf = Buffer.from(sig, "utf8");
  const expBuf = Buffer.from(expected, "utf8");
  if (sigBuf.length !== expBuf.length || !timingSafeEqual(sigBuf, expBuf))
    return null;
  const sep = payload.lastIndexOf(".");
  if (sep <= 0) return null;
  const userId = payload.slice(0, sep);
  const exp = Number(payload.slice(sep + 1));
  if (!Number.isFinite(exp) || exp <= now.getTime()) return null;
  return userId;
}

export function buildEmailDigestHTML(
  jobs: readonly DigestJobLike[],
  unsubscribeUrl: string,
  frontendUrl: string,
): string {
  const cards = jobs
    .map((job) => {
      const link = escapeHtml(
        job.applyUrl || job.sourceUrl || `${frontendUrl}/jobs`,
      );
      const seniority = job.structuredJD?.seniorityLevel
        ? `<span style="color:#6b7280;"> · ${escapeHtml(job.structuredJD.seniorityLevel)}</span>`
        : "";
      const matchNote = job.isWatchMatch
        ? "Watch match"
        : typeof job.skillsMatchedCount === "number" &&
            job.skillsMatchedCount > 0
          ? `${job.skillsMatchedCount} skill match${job.skillsMatchedCount === 1 ? "" : "es"}`
          : "";
      const metaBits = [
        escapeHtml(job.location || ""),
        escapeHtml(matchNote),
      ].filter(Boolean);
      return `
        <tr><td style="padding:16px 0;border-bottom:1px solid #e5e7eb;">
          <a href="${link}" style="color:#111827;font-size:16px;font-weight:600;text-decoration:none;">${escapeHtml(job.jobTitle || "Untitled role")}</a>
          <p style="margin:4px 0;color:#4b5563;font-size:14px;">${escapeHtml(job.companyName || "")}${seniority}</p>
          ${metaBits.length ? `<p style="margin:0;color:#6b7280;font-size:13px;">${metaBits.join(" · ")}</p>` : ""}
        </td></tr>`;
    })
    .join("\n");
  return `<!DOCTYPE html>
<html><head><meta charset="utf-8" /></head>
<body style="margin:0;padding:0;font-family:-apple-system,'Segoe UI',Roboto,Arial,sans-serif;background-color:#f3f4f6;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f3f4f6;padding:32px 0;">
    <tr><td align="center">
      <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="background-color:#ffffff;border-radius:12px;border:1px solid #e5e7eb;padding:32px;">
        <tr><td>
          <h1 style="margin:0 0 8px;font-size:20px;color:#111827;">Your JobTailor digest</h1>
          <p style="margin:0 0 8px;color:#4b5563;font-size:14px;">${jobs.length} new match${jobs.length === 1 ? "" : "es"} picked for you:</p>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${cards}</table>
          <p style="margin:24px 0 0;color:#9ca3af;font-size:12px;">
            You're receiving this because email digests are enabled in your JobTailor settings.
            <a href="${escapeHtml(unsubscribeUrl)}" style="color:#6b7280;">Unsubscribe</a>
          </p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;
}

export interface EmailDigestRunSummary {
  considered: number;
  sent: number;
  skipped: number;
  jobsSent: number;
}

export async function runEmailDigest(
  opts: { now?: Date; frequency?: "daily" | "weekly" } = {},
): Promise<EmailDigestRunSummary> {
  const now = opts.now ?? new Date();
  const summary: EmailDigestRunSummary = {
    considered: 0,
    sent: 0,
    skipped: 0,
    jobsSent: 0,
  };
  if (!isEmailConfigured()) {
    console.warn("EmailDigest: SMTP not configured - skipping run");
    return summary;
  }

  const frequencyFilter = opts.frequency
    ? [opts.frequency]
    : (["daily", "weekly"] as const);
  const users = await User.find({
    "emailDigest.enabled": true,
    "emailDigest.frequency": { $in: [...frequencyFilter] },
  }).exec();

  // Bounded batches (AUD-24): with the feed now capped per user, the
  // remaining sequential cost is per-user latency. Each user is fully
  // independent -- own feed read, own send, own document save; no shared
  // mutable state (outcomes are returned and aggregated by the caller).
  const processUser = async (
    user: (typeof users)[number],
  ): Promise<EmailDigestRunSummary> => {
    const outcome: EmailDigestRunSummary = {
      considered: 1,
      sent: 0,
      skipped: 0,
      jobsSent: 0,
    };
    try {
      const prefs = user.emailDigest as IEmailDigestPreferences | undefined;
      if (!isDigestDue(prefs, now)) {
        outcome.skipped += 1;
        return outcome;
      }
      const limit =
        prefs?.frequency === "daily" ? DIGEST_DAILY_LIMIT : DIGEST_WEEKLY_LIMIT;
      const feed = await FeedService.getPersonalizedFeed(
        user._id.toString(),
        1,
        25,
      );
      const sentIds = new Set(
        (user.digestHistory || []).map((h) => h.jobId.toString()),
      );
      const candidates = filterDigestCandidates(feed.feed, sentIds, limit);
      if (candidates.length === 0) {
        outcome.skipped += 1;
        return outcome;
      }
      const html = buildEmailDigestHTML(
        candidates,
        buildUnsubscribeUrl(user._id.toString(), now),
        config.email.frontendUrl,
      );
      const subject = `Your JobTailor digest: ${candidates.length} new match${candidates.length === 1 ? "" : "es"}`;
      const delivered = await sendEmailDigestHtml(user.email, subject, html);
      if (!delivered) {
        outcome.skipped += 1;
        return outcome;
      }
      user.digestHistory = [
        ...(user.digestHistory || []),
        ...candidates.map((job) => ({ jobId: job._id as never, sentAt: now })),
      ].slice(-DIGEST_HISTORY_CAP);
      user.emailDigest = {
        ...(prefs as IEmailDigestPreferences),
        lastSent: now,
      };
      await user.save();
      outcome.sent += 1;
      outcome.jobsSent += candidates.length;
    } catch (err) {
      outcome.skipped += 1;
      console.error("EmailDigest: failed for user", user._id.toString(), err);
    }
    return outcome;
  };

  for (let i = 0; i < users.length; i += DIGEST_CONCURRENCY) {
    const batch = users.slice(i, i + DIGEST_CONCURRENCY);
    const outcomes = await Promise.all(batch.map((user) => processUser(user)));
    for (const outcome of outcomes) {
      summary.considered += outcome.considered;
      summary.sent += outcome.sent;
      summary.skipped += outcome.skipped;
      summary.jobsSent += outcome.jobsSent;
    }
  }
  return summary;
}
