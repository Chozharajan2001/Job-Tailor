import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import mongoose from "mongoose";
import { CanonicalJob } from "../models/CanonicalJob.model.js";
import { SavedSearch } from "../models/SavedSearch.model.js";
import { Watch } from "../models/Watch.model.js";
import { Alert } from "../models/Alert.model.js";
import { AlertDispatcherService } from "../services/alert-dispatcher.service.js";
import { connectTestDb, disconnectTestDb } from "./helpers/test-db.js";

process.env.NODE_ENV = "test";

/**
 * AUD-25a: the DB prefilter in dispatchAlertsForJob must be a superset
 * of the exact JS matching semantics re-checked in the dispatcher --
 * it may prune candidates, but must never drop a true match. These
 * tests pin the tricky directions: synonym variants, substring
 * (reverse-direction) company/location filters and watches, the
 * short-query fallback, and empty searches that match everything.
 */
describe("alert-dispatcher DB prefilter (AUD-25a)", () => {
  beforeAll(async () => {
    await connectTestDb();
  });
  afterAll(async () => {
    await disconnectTestDb();
  });

  beforeEach(async () => {
    await Alert.deleteMany({});
    await SavedSearch.deleteMany({});
    await Watch.deleteMany({});
    await CanonicalJob.deleteMany({});
  });

  async function makeJob(overrides: Record<string, unknown> = {}) {
    return CanonicalJob.create({
      sourceName: "Test Source",
      companyName: "Microsoft",
      jobTitle: "Senior JavaScript Engineer",
      location: "San Francisco, CA",
      workType: "remote",
      description: "Build React apps with TypeScript and Kubernetes.",
      dedupeKey: `job-${new mongoose.Types.ObjectId().toString()}`,
      isActive: true,
      ...overrides,
    });
  }

  async function alertsFor(userId: mongoose.Types.ObjectId, jobId: unknown) {
    return Alert.find({ userId, canonicalJobId: jobId }).lean();
  }

  it("matches a synonym-variant query term (reactjs vs React in description)", async () => {
    const job = await makeJob();
    const userId = new mongoose.Types.ObjectId();
    await SavedSearch.create({ userId, name: "s", query: "reactjs" });
    await AlertDispatcherService.dispatchAlertsForJob(job);
    expect(await alertsFor(userId, job._id)).toHaveLength(1);
  });

  it("matches query 'js' against 'JavaScript' in the title", async () => {
    const job = await makeJob();
    const userId = new mongoose.Types.ObjectId();
    await SavedSearch.create({ userId, name: "s", query: "js" });
    await AlertDispatcherService.dispatchAlertsForJob(job);
    expect(await alertsFor(userId, job._id)).toHaveLength(1);
  });

  it("matches a query term that only occurs in the description", async () => {
    const job = await makeJob();
    const userId = new mongoose.Types.ObjectId();
    await SavedSearch.create({ userId, name: "s", query: "kubernetes" });
    await AlertDispatcherService.dispatchAlertsForJob(job);
    expect(await alertsFor(userId, job._id)).toHaveLength(1);
  });

  it("matches partial companyName and location filters (substring direction)", async () => {
    const job = await makeJob();
    const companyUser = new mongoose.Types.ObjectId();
    const locationUser = new mongoose.Types.ObjectId();
    await SavedSearch.create({
      userId: companyUser,
      name: "c",
      filters: { companyName: "micro" },
    });
    await SavedSearch.create({
      userId: locationUser,
      name: "l",
      filters: { location: "francisco" },
    });
    await AlertDispatcherService.dispatchAlertsForJob(job);
    expect(await alertsFor(companyUser, job._id)).toHaveLength(1);
    expect(await alertsFor(locationUser, job._id)).toHaveLength(1);
  });

  it("still rejects a workType-filtered search when the job workType differs", async () => {
    const job = await makeJob();
    const userId = new mongoose.Types.ObjectId();
    await SavedSearch.create({
      userId,
      name: "s",
      query: "kubernetes",
      filters: { workType: "onsite" },
    });
    await AlertDispatcherService.dispatchAlertsForJob(job);
    expect(await alertsFor(userId, job._id)).toHaveLength(0);
  });

  it("matches a saved search with no query and no filters (matches everything)", async () => {
    const job = await makeJob();
    const userId = new mongoose.Types.ObjectId();
    await SavedSearch.create({ userId, name: "everything" });
    await AlertDispatcherService.dispatchAlertsForJob(job);
    expect(await alertsFor(userId, job._id)).toHaveLength(1);
  });

  it("passes the short-query fallback through the prefilter (query 'c')", async () => {
    const job = await makeJob();
    const userId = new mongoose.Types.ObjectId();
    await SavedSearch.create({ userId, name: "s", query: "c" });
    await AlertDispatcherService.dispatchAlertsForJob(job);
    expect(await alertsFor(userId, job._id)).toHaveLength(1);
  });

  it("matches a company watch that is a mid-token substring of the company", async () => {
    const job = await makeJob();
    const userId = new mongoose.Types.ObjectId();
    await Watch.create({
      userId,
      type: "company",
      value: "icro",
      isEnabled: true,
    });
    await AlertDispatcherService.dispatchAlertsForJob(job);
    const alerts = await alertsFor(userId, job._id);
    expect(alerts).toHaveLength(1);
    expect(alerts[0].watchId).toBeTruthy();
  });

  it("matches a multi-word title watch", async () => {
    const job = await makeJob();
    const userId = new mongoose.Types.ObjectId();
    await Watch.create({
      userId,
      type: "title",
      value: "senior javascript",
      isEnabled: true,
    });
    await AlertDispatcherService.dispatchAlertsForJob(job);
    expect(await alertsFor(userId, job._id)).toHaveLength(1);
  });

  it("re-checks superset candidates in JS (company watch longer than the company)", async () => {
    const job = await makeJob();
    const userId = new mongoose.Types.ObjectId();
    // Contains "microsoft" (a substring-pattern alternative) so the DB
    // prefilter passes it, but the company name does not include the
    // whole watch value, so the exact JS check must reject it.
    await Watch.create({
      userId,
      type: "company",
      value: "microsoft xyz",
      isEnabled: true,
    });
    await AlertDispatcherService.dispatchAlertsForJob(job);
    expect(await alertsFor(userId, job._id)).toHaveLength(0);
  });

  it("creates no alert for a query term absent from the job", async () => {
    const job = await makeJob();
    const userId = new mongoose.Types.ObjectId();
    await SavedSearch.create({ userId, name: "s", query: "python" });
    await AlertDispatcherService.dispatchAlertsForJob(job);
    expect(await alertsFor(userId, job._id)).toHaveLength(0);
  });

  it("creates exactly one alert when a search and a watch both match the same user", async () => {
    const job = await makeJob();
    const userId = new mongoose.Types.ObjectId();
    await SavedSearch.create({ userId, name: "s", query: "kubernetes" });
    await Watch.create({
      userId,
      type: "company",
      value: "microsoft",
      isEnabled: true,
    });
    await AlertDispatcherService.dispatchAlertsForJob(job);
    expect(await alertsFor(userId, job._id)).toHaveLength(1);
  });
});
