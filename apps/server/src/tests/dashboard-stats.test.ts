import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import mongoose from "mongoose";
import { connectTestDb, disconnectTestDb } from "./helpers/test-db.js";
import { CanonicalJob } from "../models/CanonicalJob.model.js";
import { SourceRegistry } from "../models/SourceRegistry.model.js";
import { AnalyticsService } from "../services/analytics.service.js";

process.env.NODE_ENV = "test";

/**
 * getAnalyticsDashboard aggregation (#21): per-source health must come
 * from two grouped aggregations (not 2N per-source queries) and carry
 * poll-health fields (lastPolledAt/errorCount/isEnabled) so the
 * QualityDashboard stays truthful at 200+ sources.
 */
describe("getAnalyticsDashboard sourceHealth aggregation (#21)", () => {
  let sourceA: string;
  let sourceB: string;

  beforeAll(async () => {
    await connectTestDb();
  });

  beforeEach(async () => {
    await CanonicalJob.deleteMany({});
    await SourceRegistry.deleteMany({});
    const mkSource = (name: string, extra: Record<string, unknown>) =>
      SourceRegistry.create({
        name,
        sourceType: "api_connector",
        connectorType: "greenhouse",
        companyId: name.toLowerCase(),
        baseUrl: "https://boards-api.greenhouse.io",
        crawlFrequency: 360,
        extractionStrategy: "manual_input",
        trustScore: 0.5,
        ...extra,
      });
    sourceA = String(
      (
        await mkSource("Alpha", {
          isEnabled: true,
          lastPolledAt: new Date("2026-12-30T00:00:00Z"),
          errorCount: 2,
        })
      )._id,
    );
    sourceB = String(
      (await mkSource("Beta", { isEnabled: false, trustScore: 0.2 }))._id,
    );

    const mkJob = (suffix: string, extra: Record<string, unknown>) =>
      CanonicalJob.create({
        userId: new mongoose.Types.ObjectId(),
        sourceName: "Alpha",
        sourceId: new mongoose.Types.ObjectId(sourceA),
        companyName: "Alpha",
        jobTitle: `Engineer ${suffix}`,
        description: "Do engineering work on things.",
        dedupeKey: `alpha_engineer_${suffix}`,
        sourceUrl: `https://gh/alpha/${suffix}`,
        applyUrl: `https://gh/alpha/${suffix}`,
        ...extra,
      });
    await mkJob("1", { verificationState: "verified", ghostRisk: 0.9 });
    await mkJob("2", { verificationState: "verified" });
    await mkJob("3", { verificationState: "failed", ghostRisk: 0.7 });
    await mkJob("4", { verificationState: "suspicious" });
  });

  afterAll(async () => {
    await disconnectTestDb();
  });

  it("aggregates states + ghost counts per source with poll health", async () => {
    const stats = await AnalyticsService.getAnalyticsDashboard();
    const byId = new Map(stats.sourceHealth.map((s: any) => [s._id, s]));

    const alpha = byId.get(sourceA);
    expect(alpha?.states).toEqual({
      unverified: 0,
      verified: 2,
      failed: 1,
      suspicious: 1,
    });
    expect(alpha?.ghostTagged).toBe(2);
    expect(alpha?.isEnabled).toBe(true);
    expect(alpha?.errorCount).toBe(2);
    expect(alpha?.lastPolledAt).toBeInstanceOf(Date);

    const beta = byId.get(sourceB);
    expect(beta?.states).toEqual({
      unverified: 0,
      verified: 0,
      failed: 0,
      suspicious: 0,
    });
    expect(beta?.ghostTagged).toBe(0);
    expect(beta?.isEnabled).toBe(false);
  });
});
