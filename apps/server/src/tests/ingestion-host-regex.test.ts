/**
 * Ingestion host-regex regression (#L-batch): the source lookup by URL
 * host must treat the hostname literally. A host containing regex
 * metacharacters ("a+b.example.com") previously built the pattern
 * /a+b.example.com/ which does NOT match the literal string, so the
 * correctly-seeded source was missed and ingestion fell back to the
 * generic public_job_page source.
 */
import {
  describe,
  it,
  expect,
  vi,
  beforeAll,
  afterAll,
  beforeEach,
} from "vitest";

// Ingestion fire-and-forgets alert dispatch; stub it so no async DB work
// outlives disconnectTestDb (surfaces as a Vitest unhandled error).
vi.mock("../services/alert-dispatcher.service.js", () => ({
  AlertDispatcherService: {
    dispatchAlertsForJob: vi.fn().mockResolvedValue(undefined),
  },
}));
import { IngestionService } from "../services/ingestion.service.js";
import { SourceRegistry } from "../models/SourceRegistry.model.js";
import { CanonicalJob } from "../models/CanonicalJob.model.js";
import { AlertDispatcherService } from "../services/alert-dispatcher.service.js";
import { connectTestDb, disconnectTestDb } from "./helpers/test-db.js";

process.env.NODE_ENV = "test";

describe("IngestionService - literal host source resolution", () => {
  beforeAll(async () => {
    await connectTestDb();
  });

  afterAll(async () => {
    // Let any fire-and-forget async work from the last ingest settle
    // while still connected (avoids a post-disconnect unhandled rejection).
    await new Promise((resolve) => setTimeout(resolve, 250));
    await disconnectTestDb();
  });

  beforeEach(async () => {
    await CanonicalJob.deleteMany({});
    await SourceRegistry.deleteMany({});
    await IngestionService.ensureDefaultSources();
  });

  it("resolves the seeded source for a hostname containing regex metacharacters", async () => {
    const seeded = await SourceRegistry.create({
      name: "Literal Host Source",
      sourceType: "public_job_page",
      baseUrl: "https://a+b.example.com",
      crawlFrequency: 1440,
      extractionStrategy: "html_metadata",
      isEnabled: true,
      trustScore: 0.7,
    });

    const job = await IngestionService.ingestJob({
      sourceType: "public_job_page",
      sourceName: "fallback name that must not win",
      sourceUrl: "https://a+b.example.com/jobs/42",
      companyName: "LiteralCo",
      jobTitle: "Platform Engineer",
      location: "Remote",
      description: "Build and run the platform.",
    });

    expect(job.sourceId?.toString()).toBe(seeded._id.toString());
    expect(
      vi.mocked(AlertDispatcherService.dispatchAlertsForJob).mock.calls.length,
    ).toBe(1);
    expect(job.sourceName).toBe("Literal Host Source");
  });

  it("does not let a metacharacter host match a different source", async () => {
    await SourceRegistry.create({
      name: "Decoy Host Source",
      sourceType: "public_job_page",
      baseUrl: "https://aaab.example.com",
      crawlFrequency: 1440,
      extractionStrategy: "html_metadata",
      isEnabled: true,
      trustScore: 0.7,
    });

    const job = await IngestionService.ingestJob({
      sourceType: "public_job_page",
      sourceName: "fallback name that must not win",
      sourceUrl: "https://a+b.example.com/jobs/43",
      companyName: "LiteralCo",
      jobTitle: "Platform Engineer",
      location: "Remote",
      description: "Build and run the platform.",
    });

    // Unescaped, /a+b.example.com/ would match "aaab.example.com" and pick
    // the decoy; escaped, it matches neither and falls back to defaults.
    expect(job.sourceName).not.toBe("Decoy Host Source");
    expect(job.sourceId?.toString()).not.toBe(
      (
        await SourceRegistry.findOne({ name: "Decoy Host Source" })
          .lean()
          .exec()?._id
      )?.toString(),
    );
  });
});
