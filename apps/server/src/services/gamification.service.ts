import mongoose, { Types } from "mongoose";
import {
  PointsLedger,
  type GamificationEventType,
} from "../models/PointsLedger.model.js";
import {
  GamificationProfile,
  type IGamificationProfile,
} from "../models/GamificationProfile.model.js";
import { EarnedBadge } from "../models/EarnedBadge.model.js";
import { SeasonArchive } from "../models/SeasonArchive.model.js";

/**
 * Gamification service (#22): points, daily goals, streaks, badges,
 * seasons. Points are minted ONLY here, from verified server-side events
 * (job-linked resume tailored, application reaching applied/interview/
 * offer), into an append-only ledger with a unique eventKey per real
 * event - so duplicate events award once by construction. There is no
 * client-facing award endpoint and no self-clickable counter anywhere.
 */

export type { GamificationEventType };

export const POINTS_BY_EVENT: Record<GamificationEventType, number> = {
  resume_tailored: 10,
  application_applied: 20,
  outcome_interview: 30,
  outcome_offer: 50,
};

/** Anti-farm caps: max awarded events per type per UTC day. */
export const DAILY_EVENT_CAPS: Record<GamificationEventType, number> = {
  resume_tailored: 5,
  application_applied: 5,
  outcome_interview: 3,
  outcome_offer: 2,
};

/** Anti-farm cap: max points mintable per UTC day across all types. */
export const DAILY_POINTS_CAP = 200;

/** Daily goals are user-settable between 0 and this bound. */
export const MAX_DAILY_GOAL = 5;

// ??? Seasons & days (all UTC, matching the analytics bucketing) ???

export function seasonIdFor(date: Date = new Date()): string {
  const quarter = Math.floor(date.getUTCMonth() / 3) + 1;
  return `${date.getUTCFullYear()}-Q${quarter}`;
}

export function dayKeyFor(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function startOfUtcDay(date: Date): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Current streak in days: consecutive UTC days with >= 1 ledger entry,
 * ending today - or yesterday if today has no entry yet (the day is not
 * over, so the streak is still alive). Empty/gapped history = 0.
 */
export function computeStreakDays(
  dayKeys: Iterable<string>,
  now: Date = new Date(),
): number {
  const days = new Set(dayKeys);
  let cursor = startOfUtcDay(now).getTime();
  if (!days.has(dayKeyFor(new Date(cursor)))) {
    cursor -= DAY_MS;
    if (!days.has(dayKeyFor(new Date(cursor)))) return 0;
  }
  let streak = 0;
  while (days.has(dayKeyFor(new Date(cursor)))) {
    streak += 1;
    cursor -= DAY_MS;
  }
  return streak;
}

// ??? Badge rules ????????????????????????????????????????????????

export type BadgeMetric =
  | "tailored"
  | "applied"
  | "interview"
  | "offer"
  | "seasonPoints"
  | "streak";

export interface BadgeRule {
  id: string;
  label: string;
  tier: "bronze" | "silver" | "gold";
  metric: BadgeMetric;
  target: number;
  description: string;
}

/**
 * Badge rule table. Metrics are per-SEASON counts (except streak, which
 * is current), evaluated after every award and stored once per season.
 */
export const BADGE_RULES: BadgeRule[] = [
  {
    id: "first-tailoring",
    label: "First Tailoring",
    tier: "bronze",
    metric: "tailored",
    target: 1,
    description: "Tailor a resume to a job",
  },
  {
    id: "first-application",
    label: "First Application",
    tier: "bronze",
    metric: "applied",
    target: 1,
    description: "Submit your first application",
  },
  {
    id: "tailoring-ten",
    label: "Ten Tailored",
    tier: "silver",
    metric: "tailored",
    target: 10,
    description: "Tailor 10 resumes this season",
  },
  {
    id: "applications-ten",
    label: "Ten Applications",
    tier: "silver",
    metric: "applied",
    target: 10,
    description: "Apply to 10 jobs this season",
  },
  {
    id: "streak-seven",
    label: "7-Day Streak",
    tier: "silver",
    metric: "streak",
    target: 7,
    description: "Keep a 7-day activity streak",
  },
  {
    id: "first-interview",
    label: "Interview Earned",
    tier: "gold",
    metric: "interview",
    target: 1,
    description: "Reach interview stage",
  },
  {
    id: "first-offer",
    label: "Offer Earned",
    tier: "gold",
    metric: "offer",
    target: 1,
    description: "Receive an offer",
  },
  {
    id: "points-500",
    label: "500 Season Points",
    tier: "gold",
    metric: "seasonPoints",
    target: 500,
    description: "Earn 500 points in one season",
  },
];

const METRIC_EVENT_TYPE: Partial<Record<BadgeMetric, GamificationEventType>> = {
  tailored: "resume_tailored",
  applied: "application_applied",
  interview: "outcome_interview",
  offer: "outcome_offer",
};

type SeasonCounts = Record<GamificationEventType, number>;

interface SeasonTotals {
  counts: SeasonCounts;
  points: number;
}

function emptyCounts(): SeasonCounts {
  return {
    resume_tailored: 0,
    application_applied: 0,
    outcome_interview: 0,
    outcome_offer: 0,
  };
}

async function seasonTotals(
  userId: Types.ObjectId | string,
  seasonId: string,
): Promise<SeasonTotals> {
  const entries = await PointsLedger.find({ userId, seasonId })
    .select("eventType points")
    .lean()
    .exec();
  const totals: SeasonTotals = { counts: emptyCounts(), points: 0 };
  for (const entry of entries) {
    totals.counts[entry.eventType as GamificationEventType] += 1;
    totals.points += entry.points;
  }
  return totals;
}

async function streakForUser(
  userId: Types.ObjectId | string,
  now: Date,
): Promise<number> {
  // AUD-53/AUD-38: aggregate DISTINCT UTC award days in Mongo instead
  // of loading the user's full ledger into memory on every award.
  // $dateToString with timezone UTC yields exactly the dayKeyFor()
  // strings (ISO date portion, UTC), and computeStreakDays applies
  // the unchanged today/yesterday-anchored consecutive-day rules to
  // that distinct-day set, so the streak value is identical.
  // (Aggregation pipelines do not cast string ids, hence ObjectId.)
  const rows = await PointsLedger.aggregate<{ _id: string }>([
    { $match: { userId: new mongoose.Types.ObjectId(String(userId)) } },
    {
      $group: {
        _id: {
          $dateToString: {
            format: "%Y-%m-%d",
            date: "$createdAt",
            timezone: "UTC",
          },
        },
      },
    },
  ]).exec();
  return computeStreakDays(
    rows.map((r) => r._id),
    now,
  );
}

interface BadgeMetrics {
  tailored: number;
  applied: number;
  interview: number;
  offer: number;
  seasonPoints: number;
  streak: number;
}

async function badgeMetrics(
  userId: Types.ObjectId | string,
  seasonId: string,
  now: Date,
): Promise<BadgeMetrics> {
  // AUD-53: season totals and the distinct-days streak are
  // independent reads - run them concurrently.
  const [totals, streak] = await Promise.all([
    seasonTotals(userId, seasonId),
    streakForUser(userId, now),
  ]);
  return {
    tailored: totals.counts.resume_tailored,
    applied: totals.counts.application_applied,
    interview: totals.counts.outcome_interview,
    offer: totals.counts.outcome_offer,
    seasonPoints: totals.points,
    streak,
  };
}

/**
 * Evaluate every badge rule against current season metrics and store any
 * newly-earned badges. Idempotent: the (userId, badgeId, seasonId) unique
 * index + $setOnInsert upsert means re-evaluation never duplicates.
 */
export async function evaluateBadges(
  userId: Types.ObjectId | string,
  now: Date = new Date(),
): Promise<string[]> {
  const seasonId = seasonIdFor(now);
  const metrics = await badgeMetrics(userId, seasonId, now);
  // AUD-53: one bulkWrite replaces an awaited updateOne per rule.
  // $setOnInsert + the (userId, badgeId, seasonId) unique index keep
  // this idempotent exactly as the sequential version was.
  const qualifying = BADGE_RULES.filter(
    (rule) => metrics[rule.metric] >= rule.target,
  );
  if (qualifying.length === 0) return [];
  const res = await EarnedBadge.bulkWrite(
    qualifying.map((rule) => ({
      updateOne: {
        filter: { userId, badgeId: rule.id, seasonId },
        update: {
          $setOnInsert: { userId, badgeId: rule.id, seasonId, earnedAt: now },
        },
        upsert: true,
      },
    })),
  );
  // bulkWrite reports upserts keyed by originating operation index;
  // an index present there was newly inserted by this call (the same
  // signal the old per-rule upsertedCount check used), and iterating
  // `qualifying` preserves BADGE_RULES order in the result.
  const earnedNow = qualifying
    .filter((_, idx) => res.upsertedIds[idx] !== undefined)
    .map((rule) => rule.id);
  return earnedNow;
}

// ??? Profile / settings ?????????????????????????????????????????

export async function getOrCreateProfile(
  userId: Types.ObjectId | string,
): Promise<IGamificationProfile> {
  const profile = await GamificationProfile.findOneAndUpdate(
    { userId },
    {
      $setOnInsert: {
        userId,
        optOut: false,
        dailyGoals: { tailored: 1, applied: 1 },
      },
    },
    { upsert: true, returnDocument: "after" },
  ).exec();
  return profile as IGamificationProfile;
}

export interface GamificationSettingsPatch {
  optOut?: boolean;
  dailyGoals?: { tailored?: number; applied?: number };
}

export class InvalidGamificationSettingsError extends Error {
  readonly code = "INVALID_GAMIFICATION_SETTINGS";
  constructor(message: string) {
    super(message);
    this.name = "InvalidGamificationSettingsError";
  }
}

/**
 * Update opt-out / daily goals. Goals must be integers in
 * [0, MAX_DAILY_GOAL] (defense in depth behind the route Zod schema).
 * Turning opt-out back off does not backfill - awards resume from the
 * next real event.
 */
export async function updateSettings(
  userId: Types.ObjectId | string,
  patch: GamificationSettingsPatch,
  now: Date = new Date(),
) {
  await getOrCreateProfile(userId);
  const setFields: Record<string, unknown> = {};
  if (patch.optOut !== undefined) {
    if (typeof patch.optOut !== "boolean") {
      throw new InvalidGamificationSettingsError("optOut must be a boolean.");
    }
    setFields.optOut = patch.optOut;
  }
  if (patch.dailyGoals !== undefined) {
    for (const key of ["tailored", "applied"] as const) {
      const value = patch.dailyGoals[key];
      if (value !== undefined) {
        if (!Number.isInteger(value) || value < 0 || value > MAX_DAILY_GOAL) {
          throw new InvalidGamificationSettingsError(
            `dailyGoals.${key} must be an integer between 0 and ${MAX_DAILY_GOAL}.`,
          );
        }
        setFields[`dailyGoals.${key}`] = value;
      }
    }
  }
  if (Object.keys(setFields).length === 0) {
    throw new InvalidGamificationSettingsError(
      "Provide optOut and/or dailyGoals to update.",
    );
  }
  await GamificationProfile.updateOne({ userId }, { $set: setFields }).exec();
  return getSummary(userId, now);
}

// ??? Awards ?????????????????????????????????????????????????????

/**
 * Mint points for one verified event. Returns the ledger entry, or null
 * when the award is suppressed for a legitimate reason: opt-out, the
 * same eventKey already awarded (duplicate), or a daily anti-farm cap
 * (per-type count or total points). Suppressed awards write nothing.
 */
export async function awardEvent(
  userId: Types.ObjectId | string,
  eventType: GamificationEventType,
  eventKey: string,
  now: Date = new Date(),
) {
  const profile = await getOrCreateProfile(userId);
  if (profile.optOut) return null;

  const existing = await PointsLedger.findOne({ eventKey })
    .select("_id")
    .lean()
    .exec();
  if (existing) return null;

  const dayStart = startOfUtcDay(now);
  const dayEnd = new Date(dayStart.getTime() + DAY_MS);
  const todayFilter = {
    userId,
    createdAt: { $gte: dayStart, $lt: dayEnd },
  };
  const [typeCountToday, todayEntries] = await Promise.all([
    PointsLedger.countDocuments({ ...todayFilter, eventType }).exec(),
    PointsLedger.find(todayFilter).select("points").lean().exec(),
  ]);
  if (typeCountToday >= DAILY_EVENT_CAPS[eventType]) return null;
  const pointsToday = todayEntries.reduce((sum, e) => sum + e.points, 0);
  const points = POINTS_BY_EVENT[eventType];
  if (pointsToday + points > DAILY_POINTS_CAP) return null;

  let entry;
  try {
    entry = await PointsLedger.create({
      userId,
      eventKey,
      eventType,
      points,
      seasonId: seasonIdFor(now),
    });
  } catch (err) {
    // A parallel hook won the unique eventKey race - that is a duplicate.
    if ((err as { code?: number })?.code === 11000) return null;
    throw err;
  }

  await evaluateBadges(userId, now);
  return entry;
}

/**
 * Hook-safe award: gamification observes the main operation, it never
 * breaks it. Failures are logged and swallowed so a points hiccup can
 * never fail a tailor/application request that already succeeded.
 */
export async function awardEventSafe(
  userId: Types.ObjectId | string,
  eventType: GamificationEventType,
  eventKey: string,
  now: Date = new Date(),
) {
  try {
    return await awardEvent(userId, eventType, eventKey, now);
  } catch (err) {
    console.error(`Gamification award failed (${eventType}/${eventKey}):`, err);
    return null;
  }
}

// ??? Summary (dashboard surface) ????????????????????????????????

export interface GamificationSummary {
  enabled: boolean;
  optOut: boolean;
  settings: {
    optOut: boolean;
    dailyGoals: { tailored: number; applied: number };
  };
  seasonId: string;
  seasonPoints: number;
  lifetimePoints: number;
  streak: number;
  today: { tailored: number; applied: number; points: number };
  badges: Array<{
    badgeId: string;
    label: string;
    tier: BadgeRule["tier"];
    earnedAt: Date;
  }>;
  nextBadge: {
    badgeId: string;
    label: string;
    tier: BadgeRule["tier"];
    current: number;
    target: number;
  } | null;
}

export async function getSummary(
  userId: Types.ObjectId | string,
  now: Date = new Date(),
): Promise<GamificationSummary> {
  const profile = await getOrCreateProfile(userId);
  const seasonId = seasonIdFor(now);
  const settings = {
    optOut: profile.optOut,
    dailyGoals: {
      tailored: profile.dailyGoals?.tailored ?? 1,
      applied: profile.dailyGoals?.applied ?? 1,
    },
  };

  if (profile.optOut) {
    return {
      enabled: false,
      optOut: true,
      settings,
      seasonId,
      seasonPoints: 0,
      lifetimePoints: 0,
      streak: 0,
      today: { tailored: 0, applied: 0, points: 0 },
      badges: [],
      nextBadge: null,
    };
  }

  const metrics = await badgeMetrics(userId, seasonId, now);
  const lifetimeAgg = await PointsLedger.aggregate<{ total: number }>([
    { $match: { userId: new mongoose.Types.ObjectId(String(userId)) } },
    { $group: { _id: null, total: { $sum: "$points" } } },
  ]).exec();
  const lifetimePoints = lifetimeAgg[0]?.total ?? 0;

  const dayStart = startOfUtcDay(now);
  const dayEnd = new Date(dayStart.getTime() + DAY_MS);
  const todayEntries = await PointsLedger.find({
    userId,
    createdAt: { $gte: dayStart, $lt: dayEnd },
  })
    .select("eventType points")
    .lean()
    .exec();
  const today = { tailored: 0, applied: 0, points: 0 };
  for (const entry of todayEntries) {
    today.points += entry.points;
    if (entry.eventType === "resume_tailored") today.tailored += 1;
    if (entry.eventType === "application_applied") today.applied += 1;
  }

  const earned = await EarnedBadge.find({ userId, seasonId })
    .sort({ earnedAt: 1 })
    .lean()
    .exec();
  const ruleById = new Map(BADGE_RULES.map((r) => [r.id, r]));
  const badges = earned.map((b) => {
    const rule = ruleById.get(b.badgeId);
    return {
      badgeId: b.badgeId,
      label: rule?.label ?? b.badgeId,
      tier: rule?.tier ?? ("bronze" as const),
      earnedAt: b.earnedAt,
    };
  });

  // Next badge: the unearned rule with the highest progress ratio
  // (ties break by rule order, so gentle first-step badges lead early).
  const earnedIds = new Set(earned.map((b) => b.badgeId));
  let nextBadge: GamificationSummary["nextBadge"] = null;
  let bestRatio = -1;
  for (const rule of BADGE_RULES) {
    if (earnedIds.has(rule.id)) continue;
    const current = metrics[rule.metric];
    const ratio = current / rule.target;
    if (ratio > bestRatio) {
      bestRatio = ratio;
      nextBadge = {
        badgeId: rule.id,
        label: rule.label,
        tier: rule.tier,
        current: Math.min(current, rule.target),
        target: rule.target,
      };
    }
  }

  return {
    enabled: true,
    optOut: false,
    settings,
    seasonId,
    seasonPoints: metrics.seasonPoints,
    lifetimePoints,
    streak: metrics.streak,
    today,
    badges,
    nextBadge,
  };
}

// ??? Season rollover ????????????????????????????????????????????

/**
 * Archive every finished season that has ledger activity. Idempotent by
 * construction: the (userId, seasonId) unique index + $setOnInsert
 * upsert means repeat runs (daily cron, manual calls, restarts) leave
 * exactly one identical archive per season. Counters need no reset -
 * they are always derived per-season from the untouched ledger.
 */
export async function rolloverSeasons(now: Date = new Date()) {
  const currentSeasonId = seasonIdFor(now);
  const entries = await PointsLedger.find({
    seasonId: { $ne: currentSeasonId },
  })
    .select("userId seasonId eventType points")
    .lean()
    .exec();

  interface SeasonGroup {
    userId: Types.ObjectId;
    seasonId: string;
    totalPoints: number;
    countsByType: Partial<Record<GamificationEventType, number>>;
    badgesEarned: string[];
  }
  const groups = new Map<string, SeasonGroup>();
  for (const entry of entries) {
    const key = `${entry.userId}|${entry.seasonId}`;
    let group = groups.get(key);
    if (!group) {
      group = {
        userId: entry.userId,
        seasonId: entry.seasonId,
        totalPoints: 0,
        countsByType: {},
        badgesEarned: [],
      };
      groups.set(key, group);
    }
    group.totalPoints += entry.points;
    const type = entry.eventType as GamificationEventType;
    group.countsByType[type] = (group.countsByType[type] ?? 0) + 1;
  }

  const earnedBadges = await EarnedBadge.find({
    seasonId: { $ne: currentSeasonId },
  })
    .select("userId badgeId seasonId")
    .lean()
    .exec();
  for (const badge of earnedBadges) {
    const group = groups.get(`${badge.userId}|${badge.seasonId}`);
    if (group) group.badgesEarned.push(badge.badgeId);
  }

  let archived = 0;
  for (const group of groups.values()) {
    const res = await SeasonArchive.updateOne(
      { userId: group.userId, seasonId: group.seasonId },
      {
        $setOnInsert: {
          userId: group.userId,
          seasonId: group.seasonId,
          totalPoints: group.totalPoints,
          countsByType: group.countsByType,
          badgesEarned: group.badgesEarned,
          archivedAt: now,
        },
      },
      { upsert: true },
    ).exec();
    archived += res.upsertedCount ?? 0;
  }

  return { archived, seasons: groups.size };
}
