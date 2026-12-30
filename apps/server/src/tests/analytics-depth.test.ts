import { describe, it, expect, beforeAll, afterAll } from "vitest";
import express from "express";
import request from "supertest";
import bcrypt from "bcryptjs";
import { connectTestDb, disconnectTestDb } from "./helpers/test-db.js";
import { Application } from "../models/Application.model.js";
import { Job } from "../models/Job.model.js";
import { Resume } from "../models/Resume.model.js";
import { User } from "../models/User.model.js";
import {
  getTimeSeries,
  getScoreCohorts,
} from "../controllers/analytics.controller.js";

process.env.NODE_ENV = "test";

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

function weekStartUtc(d = new Date()): Date {
  const x = new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()),
  );
  const shift = (x.getUTCDay() + 6) % 7;
  x.setUTCDate(x.getUTCDate() - shift);
  return x;
}

/** A date `dayOffset` days into the week `weeksAgo` weeks before this week. */
function atWeek(weeksAgo: number, dayOffset = 1): Date {
  return new Date(
    weekStartUtc().getTime() -
      weeksAgo * WEEK_MS +
      dayOffset * 24 * 60 * 60 * 1000,
  );
}

function makeApp(userId: string) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.user = { userId, email: "t@t.co" };
    next();
  });
  app.get("/analytics/time-series", getTimeSeries);
  app.get("/analytics/score-cohorts", getScoreCohorts);
  return app;
}

describe("analytics depth (#10): time-series + score cohorts", () => {
  let userId: string;
  let otherUserId: string;
  const resumeByScore = new Map<number, string>();

  async function makeResume(user: string, score: number): Promise<string> {
    const r = await Resume.create({
      userId: user,
      version: 1,
      versionLabel: `v-score-${score}`,
      tailoredSummary: "Summary",
      skills: [],
      experience: [],
      projects: [],
      atsScore: {
        overallScore: score,
        keywordMatchScore: score,
        semanticMatchScore: score,
        sectionCompletenessScore: score,
        formatScore: score,
        breakdown: {
          matchedSkills: [],
          missingSkills: [],
          weakSkills: [],
          actionItems: [],
        },
      },
    });
    resumeByScore.set(score, String(r._id));
    return String(r._id);
  }

  let jobSeq = 0;
  async function makeApplication(opts: {
    user: string;
    status: string;
    resumeId?: string;
    createdAt: Date;
  }) {
    // applications have a unique (userId, jobId) index - one job each.
    jobSeq += 1;
    const job = await Job.create({
      userId: opts.user,
      companyName: "Acme",
      jobTitle: `Role ${jobSeq}`,
      jdRawText: "Build things.",
    });
    const app = await Application.create({
      userId: opts.user,
      jobId: job._id,
      status: opts.status,
      resumeId: opts.resumeId,
      previousStatus: [],
      timelineEvents: [],
      reminders: [],
      callbackReceived: false,
    });
    // createdAt is set explicitly so week bucketing is deterministic.
    // Native driver: Mongoose timestamps protect createdAt in updates.
    await Application.collection.updateOne(
      { _id: app._id },
      { $set: { createdAt: opts.createdAt } },
    );
    return app;
  }

  beforeAll(async () => {
    await connectTestDb();
    const mkUser = (email: string) =>
      User.create({
        email,
        passwordHash: bcrypt.hashSync("password123", 10),
        firstName: "A",
        lastName: "D",
        emailVerified: true,
      });
    const u = await mkUser("depth@test.co");
    const other = await mkUser("depth-other@test.co");
    userId = String(u._id);
    otherUserId = String(other._id);

    for (const score of [80, 60, 30, 75, 90, 49, 74]) {
      await makeResume(userId, score);
    }
    const r = (s: number) => resumeByScore.get(s);

    // 1 week ago: interview@80 + applied@60 -> avg 70, rate 0.5
    await makeApplication({
      user: userId,
      status: "interview",
      resumeId: r(80),
      createdAt: atWeek(1),
    });
    await makeApplication({
      user: userId,
      status: "applied",
      resumeId: r(60),
      createdAt: atWeek(1, 3),
    });
    // 3 weeks ago: offer@30 + saved (no resume) -> avg 30, rate 0.5
    await makeApplication({
      user: userId,
      status: "offer",
      resumeId: r(30),
      createdAt: atWeek(3, 2),
    });
    await makeApplication({
      user: userId,
      status: "saved",
      createdAt: atWeek(3, 4),
    });
    // 5 weeks ago: band edges 49 + 74
    await makeApplication({
      user: userId,
      status: "withdrawn",
      resumeId: r(49),
      createdAt: atWeek(5),
    });
    await makeApplication({
      user: userId,
      status: "screening",
      resumeId: r(74),
      createdAt: atWeek(5, 5),
    });
    // Oldest in-window week (11 ago): rejected@75
    await makeApplication({
      user: userId,
      status: "rejected",
      resumeId: r(75),
      createdAt: atWeek(11, 6),
    });
    // Outside the 12-week window: applied@90 (cohorts are all-time, trends are not)
    await makeApplication({
      user: userId,
      status: "applied",
      resumeId: r(90),
      createdAt: atWeek(12),
    });
    // Another user's application must never leak into U's numbers.
    await makeApplication({
      user: otherUserId,
      status: "interview",
      createdAt: atWeek(0, 1),
    });
  });

  afterAll(async () => {
    await disconnectTestDb();
  });

  it("buckets a zero-filled 12-week series with rates and linked-resume averages", async () => {
    const res = await request(makeApp(userId)).get("/analytics/time-series");
    expect(res.status).toBe(200);
    const { weeks, series } = res.body.data;
    expect(weeks).toBe(12);
    expect(series).toHaveLength(12);
    expect(series[11].weekStart).toBe(
      weekStartUtc().toISOString().slice(0, 10),
    );

    const idx = (weeksAgo: number) => 11 - weeksAgo;
    expect(series[idx(1)]).toMatchObject({
      applications: 2,
      interviews: 1,
      interviewRate: 0.5,
      avgAtsScore: 70,
    });
    expect(series[idx(3)]).toMatchObject({
      applications: 2,
      interviews: 1,
      interviewRate: 0.5,
      avgAtsScore: 30, // only the offer@30 is scored
    });
    expect(series[idx(5)]).toMatchObject({
      applications: 2,
      avgAtsScore: 61.5,
    });
    expect(series[idx(11)]).toMatchObject({
      applications: 1,
      interviews: 0,
      avgAtsScore: 75,
    });
    // Zero-filled gap week
    expect(series[idx(7)]).toMatchObject({
      applications: 0,
      interviews: 0,
      interviewRate: 0,
      avgAtsScore: null,
    });
    // 12-weeks-ago application is outside the window
    const total = series.reduce((s: number, p: any) => s + p.applications, 0);
    expect(total).toBe(7);
  });

  it("groups all-time applications into score bands vs outcomes (edges pinned)", async () => {
    const res = await request(makeApp(userId)).get("/analytics/score-cohorts");
    expect(res.status).toBe(200);
    const byBand = Object.fromEntries(
      res.body.data.cohorts.map((c: any) => [c.band, c]),
    );
    // 75 exactly lands in 75+ (A@80 interview, E@75 rejected, F@90 applied)
    expect(byBand["75+"]).toMatchObject({
      count: 3,
      interviews: 1,
      offers: 0,
      interviewRate: 0.33,
      offerRate: 0,
    });
    // 74 lands in 50-74 (B@60 applied, H@74 screening)
    expect(byBand["50-74"]).toMatchObject({
      count: 2,
      interviews: 0,
      interviewRate: 0,
    });
    // 49 lands in 0-49 (C@30 offer, G@49 withdrawn)
    expect(byBand["0-49"]).toMatchObject({
      count: 2,
      interviews: 1,
      offers: 1,
      interviewRate: 0.5,
      offerRate: 0.5,
    });
    expect(byBand["no-score"]).toMatchObject({
      count: 1,
      interviews: 0,
      interviewRate: 0,
    });
  });

  it("is per-user: the other user's application is invisible", async () => {
    const res = await request(makeApp(otherUserId)).get(
      "/analytics/time-series",
    );
    expect(res.status).toBe(200);
    const series = res.body.data.series;
    const total = series.reduce((s: number, p: any) => s + p.applications, 0);
    expect(total).toBe(1);
    expect(series[11].interviews).toBe(1);

    const cohorts = await request(makeApp(otherUserId)).get(
      "/analytics/score-cohorts",
    );
    const counts = cohorts.body.data.cohorts.map((c: any) => c.count);
    expect(counts.reduce((a: number, b: number) => a + b, 0)).toBe(1);
  });
});
