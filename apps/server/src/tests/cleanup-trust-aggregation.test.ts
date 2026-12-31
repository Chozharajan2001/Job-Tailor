import {
  describe,
  it,
  expect,
  beforeAll,
  afterAll,
  beforeEach,
  vi,
} from "vitest";
import { CanonicalJob } from "../models/CanonicalJob.model.js";
import { SourceRegistry } from "../models/SourceRegistry.model.js";
import { connectTestDb, disconnectTestDb } from "./helpers/test-db.js";

const fetchMock = vi.hoisted(() =>
  vi.fn(async () => ({
    status: 404,
    finalUrl: undefined as string | undefined,
  })),
);

vi.mock("../utils/url-guard.js", () => ({
  safeFetchText: fetchMock,
}));

import { CleanupService } from "../services/cleanup.service.js";

process.env.NODE_ENV = "test";

const DAY_MS = 24 * 60 * 60 * 1000;

async function makeSource(name: string, trustScore: number) {
  return SourceRegistry.create({
    name,
    sourceType: "public_job_page",
    baseUrl: "https://example.com",
    crawlFrequency: 1440,
    extractionStrategy: "json_ld",
    trustScore,
    isEnabled: true,
  });
}

async function makeJob(sourceId: unknown, sourceName: string, key: string) {
  // 20 days old: past the 15-day link-check cutoff for a 30-day sweep,
  // but not past the 30-day stale cutoff (updateMany must not touch it).
  return CanonicalJob.create({
    sourceId,
    sourceName,
    companyName: "Example Inc",
    jobTitle: `Engineer ${key}`,
    location: "Remote",
    workType: "remote",
    description: "Mock job description.",
    applyUrl: `https://example.com/jobs/${key}`,
    dedupeKey: `cleanup_trust_${key}`,
    isActive: true,
    verificationState: "unverified",
    firstSeenAt: new Date(Date.now() - 20 * DAY_MS),
    lastSeenAt: new Date(Date.now() - 20 * DAY_MS),
  });
}

describe("cleanupStaleJobs trust aggregation (AUD-53)", () => {
  beforeAll(async () => {
    await connectTestDb();
  });
  afterAll(async () => {
    await disconnectTestDb();
  });
  beforeEach(async () => {
    await CanonicalJob.deleteMany({});
    await SourceRegistry.deleteMany({});
    fetchMock.mockClear();
    fetchMock.mockResolvedValue({
      status: 404,
      finalUrl: undefined,
    });
  });

  it("applies every per-job decay to a shared source exactly once at the end", async () => {
    const source = await makeSource("Agg Source", 0.8);
    await makeJob(source._id, source.name, "a1");
    await makeJob(source._id, source.name, "a2");
    await makeJob(source._id, source.name, "a3");

    const count = await CleanupService.cleanupStaleJobs(30);

    expect(count).toBe(3);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    const updated = await SourceRegistry.findById(source._id);
    // 0.80 - 3 x 0.05, applied via the aggregated per-source replay
    expect(updated?.trustScore).toBe(0.65);
  });

  it("clamps aggregated decay at zero instead of going negative", async () => {
    const source = await makeSource("Clamp Source", 0.02);
    await makeJob(source._id, source.name, "c1");
    await makeJob(source._id, source.name, "c2");

    const count = await CleanupService.cleanupStaleJobs(30);

    expect(count).toBe(2);
    const updated = await SourceRegistry.findById(source._id);
    expect(updated?.trustScore).toBe(0);
  });
});
