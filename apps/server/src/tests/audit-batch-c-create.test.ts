import {
  describe,
  it,
  expect,
  beforeAll,
  afterAll,
  beforeEach,
  vi,
} from "vitest";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import { User } from "../models/User.model.js";
import { Job } from "../models/Job.model.js";
import { Application } from "../models/Application.model.js";
import { Resume } from "../models/Resume.model.js";
import { Watch } from "../models/Watch.model.js";
import { Profile } from "../models/Profile.model.js";
import { findOrCreateJob } from "../services/job-upsert.service.js";
import { createFromExtension } from "../controllers/application-extension.controller.js";
import { createProfileResume } from "../controllers/resume.controller.js";
import { createWatch } from "../controllers/watch.controller.js";
import { connectTestDb, disconnectTestDb } from "./helpers/test-db.js";
import type { ApplicationDraft } from "../services/application-draft.types.js";

// AUD-32 (Batch C): pin the idempotent/concurrent create-path behavior.
// The tailor + PDF + AI boundaries are stubbed exactly like
// extension-copilot.test.ts so the suite stays hermetic.
vi.mock("../services/ai-provider/provider-manager.js", () => ({
  aiProviderManager: {
    generateStructuredOutput: vi.fn(async () => ({
      answer: "AI drafted answer with enough detail to pass validation.",
    })),
  },
}));

vi.mock("../services/pdf-generator.service.js", async (importOriginal) => {
  const original =
    await importOriginal<
      typeof import("../services/pdf-generator.service.js")
    >();
  return {
    ...original,
    generateResumePdfBuffer: vi.fn(async () => Buffer.from("pdf-bytes-stub")),
  };
});

vi.mock("../services/resume-tailor.service.js", () => ({
  tailorResume: vi.fn(async () => ({
    tailoredSummary: "Tailored summary",
    skills: [],
    experience: [],
    projects: [],
    sectionOrder: ["skills"],
    atsScore: {
      overallScore: 80,
      keywordMatchScore: 80,
      semanticMatchScore: 80,
      sectionCompletenessScore: 80,
      formatScore: 80,
      breakdown: {
        matchedSkills: [],
        missingSkills: [],
        weakSkills: [],
        actionItems: [],
      },
    },
  })),
}));

vi.mock("../services/jd-parser.service.js", () => ({
  parseJD: vi.fn(async () => ({
    summary: "Parsed summary",
    seniorityLevel: "senior",
    focusWeights: { frontend: 80, backend: 0, devops: 0, ai: 0, mobile: 0 },
    requiredSkills: ["React"],
    preferredSkills: [],
    responsibilities: [],
    qualifications: [],
    niceToHaves: [],
    tone: "technical",
  })),
}));

import { tailoredResume } from "../controllers/extension-copilot.controller.js";

process.env.NODE_ENV = "test";

const validHash = bcrypt.hashSync("x", 10);
let seq = 0;

function draft(overrides: Partial<ApplicationDraft> = {}): ApplicationDraft {
  return {
    platform: "greenhouse",
    sourceUrl: "https://boards.greenhouse.io/acme/jobs/101",
    companyName: "Acme",
    jobTitle: "Senior Engineer",
    jdRawText: "Do engineering.",
    detectedAt: new Date().toISOString(),
    ...overrides,
  };
}

function mockRes() {
  return {
    statusCode: 200,
    payload: null as any,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(data: unknown) {
      this.payload = data;
      return this;
    },
  } as any;
}

describe("AUD-32 create-path races", () => {
  let userId: string;

  beforeAll(async () => {
    await connectTestDb();
    // Build the unique indexes explicitly so the race arbiters exist even
    // if autoIndex has not finished by the time a test starts.
    await Promise.all([
      Job.ensureIndexes(),
      Resume.ensureIndexes(),
      Watch.ensureIndexes(),
      Application.ensureIndexes(),
    ]);
  });

  afterAll(async () => {
    await disconnectTestDb();
  });

  beforeEach(async () => {
    await Job.deleteMany({});
    await Application.deleteMany({});
    await Resume.deleteMany({});
    await Watch.deleteMany({});
    await Profile.deleteMany({});
    await User.deleteMany({});
    seq += 1;
    const u = await User.create({
      email: `audit32-${seq}@x.co`,
      passwordHash: validHash,
      firstName: "O",
      lastName: "T",
      emailVerified: true,
    });
    userId = String(u._id);
  });

  it("findOrCreateJob: concurrent identical drafts collapse to one Job", async () => {
    const d = draft();
    const results = await Promise.all(
      Array.from({ length: 5 }, () => findOrCreateJob(userId, d)),
    );
    const ids = new Set(results.map((r) => String(r.job._id)));
    expect(ids.size).toBe(1);
    expect(results.filter((r) => r.created)).toHaveLength(1);
    expect(await Job.countDocuments({ userId })).toBe(1);
  });

  it("findOrCreateJob: same jobLink across users stays distinct (per-user index)", async () => {
    seq += 1;
    const other = await User.create({
      email: `audit32-other-${seq}@x.co`,
      passwordHash: validHash,
      firstName: "P",
      lastName: "Q",
      emailVerified: true,
    });
    const d = draft();
    const mine = await findOrCreateJob(userId, d);
    const theirs = await findOrCreateJob(String(other._id), d);
    expect(mine.created).toBe(true);
    expect(theirs.created).toBe(true);
    expect(String(mine.job._id)).not.toBe(String(theirs.job._id));
  });

  it("createFromExtension: concurrent duplicate reports stay idempotent", async () => {
    const d = draft();
    const a = mockRes();
    const b = mockRes();
    await Promise.all([
      createFromExtension({ body: d, user: { userId } } as any, a),
      createFromExtension({ body: d, user: { userId } } as any, b),
    ]);
    const statuses = [a.statusCode, b.statusCode].sort();
    expect(statuses).toEqual([200, 201]);
    const createdFlags = [a.payload, b.payload]
      .map((p: any) => p.data.applicationCreated)
      .sort();
    expect(createdFlags).toEqual([false, true]);
    expect(await Job.countDocuments({ userId })).toBe(1);
    expect(await Application.countDocuments({ userId })).toBe(1);
  });

  it("createProfileResume: second call is 409 PROFILE_RESUME_EXISTS, one row", async () => {
    const body = {
      versionLabel: "Master",
      tailoredSummary: "summary",
      skills: [],
      experience: [],
      projects: [],
      sectionOrder: ["summary", "skills"],
    };
    const first = mockRes();
    await createProfileResume({ user: { userId }, body } as any, first);
    expect(first.statusCode).toBe(201);

    const second = mockRes();
    await createProfileResume({ user: { userId }, body } as any, second);
    expect(second.statusCode).toBe(409);
    expect(second.payload).toMatchObject({
      success: false,
      error: { code: "PROFILE_RESUME_EXISTS" },
    });
    expect(String(second.payload.error.existingResumeId)).toBe(
      String(first.payload.data.resume._id),
    );
    expect(await Resume.countDocuments({ userId, isProfileResume: true })).toBe(
      1,
    );
  });

  it("Resume singleton: partial unique index exists and rejects a second structured master", async () => {
    const declared = Resume.schema
      .indexes()
      .find(([, opts]: any) => opts?.name === "userId_profile_resume_unique");
    expect(declared).toBeDefined();
    const [, opts]: any = declared as any;
    expect(opts.unique).toBe(true);
    expect(opts.partialFilterExpression).toMatchObject({
      isProfileResume: true,
    });

    const base = {
      userId: new mongoose.Types.ObjectId(userId),
      isProfileResume: true,
      version: 1,
      versionLabel: "Master",
    };
    await Resume.create(base);
    await expect(
      Resume.create({ ...base, versionLabel: "Master again" }),
    ).rejects.toThrow(/E11000|duplicate/i);

    // DOCX masters are versioned uploads by design (see model comment):
    // a docx profile resume does not collide with the structured singleton.
    await Resume.create({
      ...base,
      version: 2,
      versionLabel: "Master docx",
      sourceFormat: "docx",
      docxUrl: "data:docx;base64,eA==",
    });
    expect(await Resume.countDocuments({ userId, isProfileResume: true })).toBe(
      2,
    );
  });

  it("Job: per-user jobLink unique index exists", async () => {
    const declared = Job.schema
      .indexes()
      .find(([, opts]: any) => opts?.name === "userId_jobLink_unique");
    expect(declared).toBeDefined();
    const [keys, opts]: any = declared as any;
    expect(keys).toMatchObject({ userId: 1, jobLink: 1 });
    expect(opts.unique).toBe(true);
  });

  it("createWatch: concurrent duplicate maps to WATCH_EXISTS, never 500", async () => {
    const a = mockRes();
    const b = mockRes();
    const mkReq = () =>
      ({ user: { userId }, body: { type: "company", value: "Acme" } }) as any;
    await Promise.all([createWatch(mkReq(), a), createWatch(mkReq(), b)]);
    const statuses = [a.statusCode, b.statusCode].sort(
      (x: number, y: number) => x - y,
    );
    expect(statuses).toEqual([201, 400]);
    const loser = a.statusCode === 400 ? a : b;
    expect(loser.payload).toMatchObject({
      success: false,
      error: { code: "WATCH_EXISTS" },
    });
    expect(await Watch.countDocuments({ userId })).toBe(1);

    // Sequential duplicate keeps the established 400 contract.
    const c = mockRes();
    await createWatch(mkReq(), c);
    expect(c.statusCode).toBe(400);
    expect(c.payload.error.code).toBe("WATCH_EXISTS");
  });

  it("copilot tailoredResume: concurrent calls never 500 on version collision", async () => {
    await Profile.create({
      userId,
      summary: "Profile summary",
      skills: [],
      experience: [],
      education: [],
      certifications: [],
      links: {},
    });
    const job = await Job.create({
      userId,
      companyName: "Acme",
      jobTitle: "Senior Engineer",
      jdRawText: "Build React things.",
      status: "saved",
      parsedJD: {
        summary: "Parsed summary",
        seniorityLevel: "senior",
        focusWeights: { frontend: 80, backend: 0, devops: 0, ai: 0, mobile: 0 },
        requiredSkills: ["React"],
        preferredSkills: [],
        responsibilities: [],
        qualifications: [],
        niceToHaves: [],
        tone: "technical",
      } as any,
    });

    const a = mockRes();
    const b = mockRes();
    const mkReq = () =>
      ({ user: { userId }, body: { jobId: String(job._id) } }) as any;
    await Promise.all([tailoredResume(mkReq(), a), tailoredResume(mkReq(), b)]);
    expect(a.payload?.success).toBe(true);
    expect(b.payload?.success).toBe(true);

    const resumes = await Resume.find({ userId, jobId: job._id })
      .select("version")
      .lean();
    expect(resumes.length).toBeGreaterThanOrEqual(1);
    const versions = resumes.map((r: any) => r.version);
    expect(new Set(versions).size).toBe(versions.length);
  });
});
