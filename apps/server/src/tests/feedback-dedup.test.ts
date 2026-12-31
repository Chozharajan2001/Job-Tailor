import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import express from "express";
import request from "supertest";
import mongoose from "mongoose";
import { connectTestDb, disconnectTestDb } from "./helpers/test-db.js";
import { CanonicalJob } from "../models/CanonicalJob.model.js";
import { SourceRegistry } from "../models/SourceRegistry.model.js";
import { JobInteractionLog } from "../models/JobInteractionLog.model.js";
import { AnalyticsService } from "../services/analytics.service.js";
import { submitFeedback } from "../controllers/analytics.controller.js";
import { feedbackRateLimiter } from "../routes/search.routes.js";

process.env.NODE_ENV = "test";

/**
 * Feedback/click hardening (#12 residuals). Decision: keep
 * authenticated-owner semantics (the client feedback buttons act for
 * the signed-in owner and cannot hold an admin key), but trust-affecting
 * assertions dedup per (user, job, type) so repeat flags cannot decay
 * source trust repeatedly, and writes are rate-limited per IP.
 */

const userA = new mongoose.Types.ObjectId().toString();
const userB = new mongoose.Types.ObjectId().toString();
const userC = new mongoose.Types.ObjectId().toString();

let sourceId: string;
let jobId: string;

async function makeJob(suffix: string): Promise<string> {
  const job = await CanonicalJob.create({
    userId: new mongoose.Types.ObjectId(userA),
    sourceName: "Acme (Greenhouse)",
    sourceId: new mongoose.Types.ObjectId(sourceId),
    companyName: "Acme",
    jobTitle: `Engineer ${suffix}`,
    description: "Do engineering work on things.",
    dedupeKey: `acme_engineer_${suffix}`,
    sourceUrl: `https://gh/acme/${suffix}`,
    applyUrl: `https://gh/acme/${suffix}`,
  });
  return String(job._id);
}

async function trustScore(): Promise<number> {
  const source = await SourceRegistry.findById(sourceId).lean();
  return source?.trustScore ?? -1;
}

beforeAll(async () => {
  await connectTestDb();
});

beforeEach(async () => {
  await JobInteractionLog.deleteMany({});
  await CanonicalJob.deleteMany({});
  await SourceRegistry.deleteMany({});
  const source = await SourceRegistry.create({
    name: "Acme (Greenhouse)",
    sourceType: "api_connector",
    connectorType: "greenhouse",
    companyId: "acme",
    baseUrl: "https://boards-api.greenhouse.io",
    crawlFrequency: 360,
    extractionStrategy: "manual_input",
    trustScore: 0.5,
  });
  sourceId = String(source._id);
  jobId = await makeJob("main");
});

afterAll(async () => {
  await disconnectTestDb();
});

describe("AnalyticsService.logInteraction dedup (#12)", () => {
  // AUD-03 (audit 2026-12-31): sub-quorum flags are log-only signals.
  it("counts a repeat flag_spam from the same user once, with no decay below quorum", async () => {
    await AnalyticsService.logInteraction(userA, jobId, "flag_spam");
    await AnalyticsService.logInteraction(userA, jobId, "flag_spam");

    const rows = await JobInteractionLog.find({
      canonicalJobId: jobId,
      interactionType: "flag_spam",
    }).lean();
    expect(rows).toHaveLength(1);
    expect(await trustScore()).toBeCloseTo(0.5, 4);
    const job = await CanonicalJob.findById(jobId).lean();
    expect(job?.isActive).toBe(true);
  });

  it("needs the 3-user quorum before deactivating and decaying once", async () => {
    await AnalyticsService.logInteraction(userA, jobId, "flag_spam");
    await AnalyticsService.logInteraction(userB, jobId, "flag_spam");

    let rows = await JobInteractionLog.find({
      canonicalJobId: jobId,
      interactionType: "flag_spam",
    }).lean();
    expect(rows).toHaveLength(2);
    expect(await trustScore()).toBeCloseTo(0.5, 4);
    expect((await CanonicalJob.findById(jobId).lean())?.isActive).toBe(true);

    await AnalyticsService.logInteraction(userC, jobId, "flag_spam");

    rows = await JobInteractionLog.find({
      canonicalJobId: jobId,
      interactionType: "flag_spam",
    }).lean();
    expect(rows).toHaveLength(3);
    expect(await trustScore()).toBeCloseTo(0.4, 4);
    const job = await CanonicalJob.findById(jobId).lean();
    expect(job?.isActive).toBe(false);
    expect(job?.verificationState).toBe("suspicious");
  });

  it("dedups still_hiring repeats but always logs clicks", async () => {
    await AnalyticsService.logInteraction(userA, jobId, "still_hiring");
    await AnalyticsService.logInteraction(userA, jobId, "still_hiring");
    await AnalyticsService.logInteraction(userA, jobId, "click");
    await AnalyticsService.logInteraction(userA, jobId, "click");

    const stillHiring = await JobInteractionLog.countDocuments({
      canonicalJobId: jobId,
      interactionType: "still_hiring",
    });
    const clicks = await JobInteractionLog.countDocuments({
      canonicalJobId: jobId,
      interactionType: "click",
    });
    expect(stillHiring).toBe(1);
    expect(clicks).toBe(2);
  });
});

describe("feedback route rate limit (#12)", () => {
  it("answers 429 RATE_LIMITED beyond 60 writes per minute per IP", async () => {
    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => {
      req.user = { userId: userA, email: "t@t.co" } as never;
      next();
    });
    app.post("/feedback", feedbackRateLimiter, submitFeedback);

    let lastStatus = 0;
    let lastBody: { error?: { code?: string } } = {};
    for (let i = 0; i < 61; i++) {
      const res = await request(app).post("/feedback").send({
        canonicalJobId: new mongoose.Types.ObjectId().toString(),
        interactionType: "flag_spam",
      });
      lastStatus = res.status;
      lastBody = res.body;
    }
    expect(lastStatus).toBe(429);
    expect(lastBody.error?.code).toBe("RATE_LIMITED");
  });
});
