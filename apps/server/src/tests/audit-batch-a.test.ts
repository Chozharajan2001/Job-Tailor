import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import { connectTestDb, disconnectTestDb } from "./helpers/test-db.js";
import { CanonicalJob } from "../models/CanonicalJob.model.js";
import { SourceRegistry } from "../models/SourceRegistry.model.js";
import { User } from "../models/User.model.js";
import { IngestionService } from "../services/ingestion.service.js";
import { AnalyticsService } from "../services/analytics.service.js";

process.env.NODE_ENV = "test";

// AUD-02/AUD-03/AUD-04 (audit 2026-12-31, Batch A): global corpus
// integrity — untrusted ingest cannot rewrite/reactivate canonical
// rows, a single non-admin flag cannot deactivate, admins can.

let connectorSourceId: string;

beforeAll(async () => {
  await connectTestDb();
});
afterAll(async () => {
  await disconnectTestDb();
});
beforeEach(async () => {
  await CanonicalJob.deleteMany({});
  await SourceRegistry.deleteMany({});
  await User.deleteMany({});
  await IngestionService.ensureDefaultSources();
  const source = await SourceRegistry.create({
    name: "Acme (Greenhouse)",
    sourceType: "api_connector",
    connectorType: "greenhouse",
    companyId: "acme",
    baseUrl: "https://boards-api.greenhouse.io",
    crawlFrequency: 360,
    extractionStrategy: "manual_input",
    trustScore: 0.9,
  });
  connectorSourceId = String(source._id);
});

describe("AUD-02 untrusted ingest cannot mutate canonical text", () => {
  it("paste re-sighting leaves description and inactive state untouched", async () => {
    const first = await IngestionService.ingestJob({
      sourceType: "api_connector",
      sourceName: "Acme (Greenhouse)",
      sourceId: connectorSourceId,
      companyName: "Acme",
      jobTitle: "Senior Engineer",
      location: "Remote",
      description: "Trusted original body text.",
      sourceUrl: "https://gh/acme/audit-a",
      applyUrl: "https://gh/acme/audit-a",
    });
    await CanonicalJob.findByIdAndUpdate(first._id, {
      isActive: false,
      verificationState: "failed",
    });

    const again = await IngestionService.ingestFromPaste({
      jobTitle: "Senior Engineer",
      companyName: "Acme",
      jdRawText: "Attacker rewritten body text.",
      location: "Remote",
    });

    expect(String(again._id)).toBe(String(first._id));
    expect(again.description).toBe("Trusted original body text.");
    expect(again.descriptionHashChanges ?? 0).toBe(0);
    expect(again.isActive).toBe(false);
  });

  it("trusted connector re-sighting still refreshes and reactivates", async () => {
    const first = await IngestionService.ingestJob({
      sourceType: "api_connector",
      sourceName: "Acme (Greenhouse)",
      sourceId: connectorSourceId,
      companyName: "Acme",
      jobTitle: "Senior Engineer",
      location: "Remote",
      description: "Trusted original body text.",
      sourceUrl: "https://gh/acme/audit-a2",
      applyUrl: "https://gh/acme/audit-a2",
    });
    await CanonicalJob.findByIdAndUpdate(first._id, { isActive: false });

    const again = await IngestionService.ingestJob({
      sourceType: "api_connector",
      sourceName: "Acme (Greenhouse)",
      sourceId: connectorSourceId,
      companyName: "Acme",
      jobTitle: "Senior Engineer",
      location: "Remote",
      description: "Trusted rewritten body text.",
      sourceUrl: "https://gh/acme/audit-a2",
      applyUrl: "https://gh/acme/audit-a2",
    });

    expect(again.description).toBe("Trusted rewritten body text.");
    expect(again.isActive).toBe(true);
  });
});

describe("AUD-03 admin flag applies immediately (self-hosted owner path)", () => {
  it("admin flag_spam deactivates on the first flag", async () => {
    const admin = await User.create({
      email: "admin@audit.test",
      passwordHash: bcrypt.hashSync("password123", 10),
      firstName: "Ad",
      lastName: "Min",
      role: "admin",
    });
    const job = await IngestionService.ingestJob({
      sourceType: "api_connector",
      sourceName: "Acme (Greenhouse)",
      sourceId: connectorSourceId,
      companyName: "Acme",
      jobTitle: "Flagged Role",
      location: "Remote",
      description: "Body text for flagged role.",
      sourceUrl: "https://gh/acme/audit-a3",
      applyUrl: "https://gh/acme/audit-a3",
    });

    await AnalyticsService.logInteraction(
      String(admin._id),
      String(job._id),
      "flag_spam",
    );

    const after = await CanonicalJob.findById(job._id).lean();
    expect(after?.isActive).toBe(false);
    expect(after?.verificationState).toBe("suspicious");
  });
});
