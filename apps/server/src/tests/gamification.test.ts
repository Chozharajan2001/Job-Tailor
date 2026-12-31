import { describe, it, expect, beforeAll, afterAll } from "vitest";
import express from "express";
import request from "supertest";
import bcrypt from "bcryptjs";
import { connectTestDb, disconnectTestDb } from "./helpers/test-db.js";
import { User } from "../models/User.model.js";
import { Job } from "../models/Job.model.js";
import { Application } from "../models/Application.model.js";
import { PointsLedger } from "../models/PointsLedger.model.js";
import { EarnedBadge } from "../models/EarnedBadge.model.js";
import { SeasonArchive } from "../models/SeasonArchive.model.js";
import {
  awardEvent,
  computeStreakDays,
  dayKeyFor,
  getSummary,
  rolloverSeasons,
  seasonIdFor,
  updateSettings,
  InvalidGamificationSettingsError,
  DAILY_EVENT_CAPS,
} from "../services/gamification.service.js";
import {
  createApplication,
  updateStatus,
} from "../controllers/application.controller.js";
import { updateGamificationSettingsSchema } from "../routes/gamification.routes.js";

process.env.NODE_ENV = "test";

const DAY_MS = 24 * 60 * 60 * 1000;
const daysAgo = (n: number) => new Date(Date.now() - n * DAY_MS);

function makeApp(userId: string) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.user = { userId, email: "t@t.co" };
    next();
  });
  app.post("/applications", createApplication);
  app.patch("/applications/:id/status", updateStatus);
  return app;
}

async function seedLedgerEntry(opts: {
  userId: string;
  eventKey: string;
  eventType: "resume_tailored" | "application_applied";
  points: number;
  at: Date;
}) {
  const entry = await PointsLedger.create({
    userId: opts.userId,
    eventKey: opts.eventKey,
    eventType: opts.eventType,
    points: opts.points,
    seasonId: seasonIdFor(opts.at),
  });
  // createdAt is protected by Mongoose timestamps - backdate natively.
  await PointsLedger.collection.updateOne(
    { _id: entry._id },
    { $set: { createdAt: opts.at } },
  );
  return entry;
}

describe("gamification pure helpers (#22)", () => {
  it("buckets UTC quarters as season ids", () => {
    expect(seasonIdFor(new Date("2026-01-15T12:00:00Z"))).toBe("2026-Q1");
    expect(seasonIdFor(new Date("2026-03-31T23:59:59Z"))).toBe("2026-Q1");
    expect(seasonIdFor(new Date("2026-04-01T00:00:00Z"))).toBe("2026-Q2");
    expect(seasonIdFor(new Date("2026-12-30T00:00:00Z"))).toBe("2026-Q4");
  });

  it("computes streaks ending today or yesterday, stopping at gaps", () => {
    const now = new Date("2026-12-30T10:00:00Z");
    const d = (n: number) => dayKeyFor(new Date(now.getTime() - n * DAY_MS));
    expect(computeStreakDays([d(0), d(1), d(2), d(4)], now)).toBe(3);
    // today missing but yesterday chain alive -> streak still counts
    expect(computeStreakDays([d(1), d(2), d(5)], now)).toBe(2);
    // gap yesterday breaks a today-only streak at 1
    expect(computeStreakDays([d(0), d(2), d(3)], now)).toBe(1);
    expect(computeStreakDays([d(3)], now)).toBe(0);
    expect(computeStreakDays([], now)).toBe(0);
  });
});

describe("gamification service (#22)", () => {
  const users: Record<string, string> = {};

  async function makeUser(key: string): Promise<string> {
    const u = await User.create({
      email: `gamification-${key}@test.co`,
      passwordHash: bcrypt.hashSync("password123", 10),
      firstName: "G",
      lastName: key,
      emailVerified: true,
    });
    users[key] = String(u._id);
    return users[key];
  }

  beforeAll(async () => {
    await connectTestDb();
  });

  afterAll(async () => {
    await disconnectTestDb();
  });

  it("awards a real event exactly once - duplicates mint nothing", async () => {
    const userId = await makeUser("dup");
    const first = await awardEvent(
      userId,
      "resume_tailored",
      "resume:dup-1:tailored",
    );
    expect(first?.points).toBe(10);
    const second = await awardEvent(
      userId,
      "resume_tailored",
      "resume:dup-1:tailored",
    );
    expect(second).toBeNull();
    const rows = await PointsLedger.find({
      userId,
      eventType: "resume_tailored",
    }).lean();
    expect(rows).toHaveLength(1);
  });

  it("enforces the per-type daily cap (the 6th tailoring earns 0)", async () => {
    const userId = await makeUser("cap-type");
    const cap = DAILY_EVENT_CAPS.resume_tailored;
    for (let i = 0; i < cap; i += 1) {
      const entry = await awardEvent(
        userId,
        "resume_tailored",
        `resume:cap-${i}:tailored`,
      );
      expect(entry).not.toBeNull();
    }
    const beyond = await awardEvent(
      userId,
      "resume_tailored",
      "resume:cap-beyond:tailored",
    );
    expect(beyond).toBeNull();
    expect(await PointsLedger.countDocuments({ userId })).toBe(cap);
  });

  it("enforces the total daily points cap across event types", async () => {
    const userId = await makeUser("cap-total");
    for (let i = 0; i < 5; i += 1) {
      await awardEvent(
        userId,
        "application_applied",
        `application:ct-${i}:applied`,
      );
      await awardEvent(userId, "resume_tailored", `resume:ct-${i}:tailored`);
    } // 5*20 + 5*10 = 150
    const interview = await awardEvent(
      userId,
      "outcome_interview",
      "application:ct-0:outcome:interview",
    );
    expect(interview?.points).toBe(30); // 180 total
    const secondInterview = await awardEvent(
      userId,
      "outcome_interview",
      "application:ct-1:outcome:interview",
    );
    expect(secondInterview).toBeNull(); // 210 would exceed the 200 cap
    const summary = await getSummary(userId);
    expect(summary.today.points).toBe(180);
  });

  it("opt-out stops awards and reports the layer disabled; re-enable resumes", async () => {
    const userId = await makeUser("optout");
    await updateSettings(userId, { optOut: true });
    expect(
      await awardEvent(userId, "resume_tailored", "resume:oo-1:tailored"),
    ).toBeNull();
    const disabled = await getSummary(userId);
    expect(disabled.enabled).toBe(false);
    expect(disabled.optOut).toBe(true);
    expect(disabled.seasonPoints).toBe(0);

    await updateSettings(userId, { optOut: false });
    const resumed = await awardEvent(
      userId,
      "resume_tailored",
      "resume:oo-2:tailored",
    );
    expect(resumed?.points).toBe(10);
  });

  it("rejects out-of-range daily goals in the service layer", async () => {
    const userId = await makeUser("bargoals");
    await expect(
      updateSettings(userId, { dailyGoals: { tailored: 99 } }),
    ).rejects.toBeInstanceOf(InvalidGamificationSettingsError);
    await expect(
      updateSettings(userId, { dailyGoals: { applied: -1 } }),
    ).rejects.toBeInstanceOf(InvalidGamificationSettingsError);
    await expect(updateSettings(userId, {})).rejects.toBeInstanceOf(
      InvalidGamificationSettingsError,
    );
    const summary = await updateSettings(userId, {
      dailyGoals: { tailored: 3 },
    });
    expect(summary.settings.dailyGoals.tailored).toBe(3);
    expect(summary.settings.dailyGoals.applied).toBe(1); // untouched default
  });

  it("route Zod schema rejects bad goal shapes before the service", () => {
    expect(
      updateGamificationSettingsSchema.safeParse({
        dailyGoals: { tailored: 99 },
      }).success,
    ).toBe(false);
    expect(
      updateGamificationSettingsSchema.safeParse({
        dailyGoals: { applied: -1 },
      }).success,
    ).toBe(false);
    expect(updateGamificationSettingsSchema.safeParse({}).success).toBe(false);
    expect(
      updateGamificationSettingsSchema.safeParse({ optOut: true }).success,
    ).toBe(true);
    expect(
      updateGamificationSettingsSchema.safeParse({
        dailyGoals: { tailored: 0, applied: 5 },
      }).success,
    ).toBe(true);
  });

  it("awards the first-tailoring badge once and moves to the next badge", async () => {
    const userId = await makeUser("badges");
    await awardEvent(userId, "resume_tailored", "resume:bd-1:tailored");
    await awardEvent(userId, "resume_tailored", "resume:bd-2:tailored");
    const seasonId = seasonIdFor();
    const badgeRows = await EarnedBadge.find({
      userId,
      badgeId: "first-tailoring",
      seasonId,
    }).lean();
    expect(badgeRows).toHaveLength(1);

    const summary = await getSummary(userId);
    expect(summary.badges.map((b) => b.badgeId)).toContain("first-tailoring");
    expect(summary.badges[0]?.label).toBe("First Tailoring");
    expect(summary.nextBadge?.badgeId).not.toBe("first-tailoring");
    expect(summary.seasonPoints).toBe(20);
  });

  it("computes a streak from backdated ledger days", async () => {
    const userId = await makeUser("streak");
    await seedLedgerEntry({
      userId,
      eventKey: "resume:streak-yesterday:tailored",
      eventType: "resume_tailored",
      points: 10,
      at: daysAgo(1),
    });
    await seedLedgerEntry({
      userId,
      eventKey: "application:streak-2d:applied",
      eventType: "application_applied",
      points: 20,
      at: daysAgo(2),
    });
    const summary = await getSummary(userId);
    expect(summary.streak).toBe(2);
  });

  it("streak counts distinct days once even with duplicate same-day awards (AUD-53)", async () => {
    const userId = await makeUser("streak-distinct");
    const seeds: Array<[string, Date]> = [
      ["resume:ds-today-a:tailored", daysAgo(0)],
      ["resume:ds-today-b:tailored", daysAgo(0)],
      ["resume:ds-yesterday:tailored", daysAgo(1)],
      ["resume:ds-gap-3d:tailored", daysAgo(3)],
    ];
    for (const [eventKey, at] of seeds) {
      await seedLedgerEntry({
        userId,
        eventKey,
        eventType: "resume_tailored",
        points: 10,
        at,
      });
    }
    const summary = await getSummary(userId);
    // today (x2 counts once) + yesterday, then a gap at 2 days ago
    expect(summary.streak).toBe(2);
  });

  it("season rollover archives once and is idempotent on re-run", async () => {
    const userId = await makeUser("rollover");
    const past = new Date(
      Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() - 3, 15),
    );
    const pastSeason = seasonIdFor(past);
    expect(pastSeason).not.toBe(seasonIdFor());
    await seedLedgerEntry({
      userId,
      eventKey: "resume:roll-1:tailored",
      eventType: "resume_tailored",
      points: 10,
      at: past,
    });
    await seedLedgerEntry({
      userId,
      eventKey: "application:roll-1:applied",
      eventType: "application_applied",
      points: 20,
      at: past,
    });
    await EarnedBadge.create({
      userId,
      badgeId: "first-tailoring",
      seasonId: pastSeason,
      earnedAt: past,
    });

    const ledgerBefore = await PointsLedger.countDocuments({ userId });
    const first = await rolloverSeasons();
    expect(first.archived).toBeGreaterThanOrEqual(1);

    const archive = await SeasonArchive.findOne({
      userId,
      seasonId: pastSeason,
    }).lean();
    expect(archive?.totalPoints).toBe(30);
    expect(archive?.countsByType).toMatchObject({
      resume_tailored: 1,
      application_applied: 1,
    });
    expect(archive?.badgesEarned).toContain("first-tailoring");

    const second = await rolloverSeasons();
    expect(second.archived).toBe(0);
    expect(
      await SeasonArchive.countDocuments({ userId, seasonId: pastSeason }),
    ).toBe(1);
    expect(await PointsLedger.countDocuments({ userId })).toBe(ledgerBefore);
  });

  it("isolates summaries per user", async () => {
    const fresh = await makeUser("isolated");
    const summary = await getSummary(fresh);
    expect(summary.seasonPoints).toBe(0);
    expect(summary.lifetimePoints).toBe(0);
    expect(summary.badges).toHaveLength(0);
    expect(summary.streak).toBe(0);
  });

  it("application create + status transitions mint points via the controllers", async () => {
    const userId = await makeUser("hooks");
    const app = makeApp(userId);

    const job = await Job.create({
      userId,
      companyName: "HookCo",
      jobTitle: "Hooked Role",
      jdRawText: "Build hooks.",
    });
    const created = await request(app)
      .post("/applications")
      .send({ jobId: String(job._id) });
    expect(created.status).toBe(201);
    const applicationId = created.body.data.application._id as string;

    const appliedRows = await PointsLedger.find({
      userId,
      eventKey: `application:${applicationId}:applied`,
    }).lean();
    expect(appliedRows).toHaveLength(1);
    expect(appliedRows[0]?.points).toBe(20);

    const moved = await request(app)
      .patch(`/applications/${applicationId}/status`)
      .send({ status: "interview" });
    expect(moved.status).toBe(200);
    const interviewRows = await PointsLedger.find({
      userId,
      eventKey: `application:${applicationId}:outcome:interview`,
    }).lean();
    expect(interviewRows).toHaveLength(1);

    // Moving back to applied awards nothing new (anti-farm).
    const back = await request(app)
      .patch(`/applications/${applicationId}/status`)
      .send({ status: "applied" });
    expect(back.status).toBe(200);
    expect(
      await PointsLedger.countDocuments({
        userId,
        eventType: "application_applied",
      }),
    ).toBe(1);

    // A saved-only application mints nothing.
    const job2 = await Job.create({
      userId,
      companyName: "HookCo",
      jobTitle: "Saved Role",
      jdRawText: "Later.",
    });
    const saved = await request(app)
      .post("/applications")
      .send({ jobId: String(job2._id), status: "saved" });
    expect(saved.status).toBe(201);
    const savedId = saved.body.data.application._id as string;
    expect(
      await PointsLedger.countDocuments({
        eventKey: `application:${savedId}:applied`,
      }),
    ).toBe(0);
  });
});
