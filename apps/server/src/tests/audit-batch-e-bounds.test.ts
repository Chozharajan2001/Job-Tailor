import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import request from "supertest";
import mongoose from "mongoose";
import app from "../app.js";
import * as authService from "../services/auth.service.js";
import { User } from "../models/User.model.js";
import { Application } from "../models/Application.model.js";
import { Resume } from "../models/Resume.model.js";
import { Alert } from "../models/Alert.model.js";
import { AnswerVault } from "../models/AnswerVault.model.js";
import { CanonicalJob } from "../models/CanonicalJob.model.js";
import { listApplications } from "../controllers/application.controller.js";
import { getResumePerformance } from "../controllers/analytics.controller.js";
import { listAlerts } from "../controllers/alert.controller.js";
import { listAnswers } from "../services/answer-vault.service.js";
import { connectTestDb, disconnectTestDb } from "./helpers/test-db.js";

// AUD-38 (Batch E slice 2): Zod input bounds, bounded list windows and
// the missing query indexes. HTTP tests go through the real app with a
// real (in-memory) auth user, mirroring feed-query-validation.test.ts;
// list-window tests call controllers directly with mock req/res like
// audit-batch-c-create.test.ts.

process.env.NODE_ENV = "test";

let accessToken = "";
let userId = "";

beforeAll(async () => {
  await connectTestDb();
  const registered = await authService.registerUser({
    email: "audit-e-bounds@example.com",
    password: "SecurePassword123!",
    firstName: "AuditE",
    lastName: "Bounds",
  });
  await authService.verifyEmail(registered.verificationToken);
  const login = await authService.loginUser(
    "audit-e-bounds@example.com",
    "SecurePassword123!",
    "audit-e-bounds-agent",
    "127.0.0.1",
  );
  accessToken = login.accessToken;
  userId = String(login.user._id);
  await Promise.all([
    Application.ensureIndexes(),
    Resume.ensureIndexes(),
    CanonicalJob.ensureIndexes(),
    User.ensureIndexes(),
  ]);
});

afterAll(async () => {
  await User.deleteMany({ email: "audit-e-bounds@example.com" });
  await disconnectTestDb();
});

beforeEach(async () => {
  await Application.deleteMany({});
  await Resume.deleteMany({});
  await Alert.deleteMany({});
  await AnswerVault.deleteMany({});
});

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

function authPost(path: string) {
  return request(app).post(path).set("Authorization", `Bearer ${accessToken}`);
}

function authPut(path: string) {
  return request(app).put(path).set("Authorization", `Bearer ${accessToken}`);
}

describe("AUD-38 zod bounds -> 400 VALIDATION_ERROR", () => {
  it("job create: jdRawText over 200k chars is rejected", async () => {
    const res = await authPost("/api/v1/jobs").send({
      companyName: "Acme",
      jobTitle: "Engineer",
      jdRawText: "x".repeat(200_001),
    });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(
      res.body.error.details.map((d: { field: string }) => d.field),
    ).toContain("jdRawText");
  });

  it("job update: jdRawText over 200k chars is rejected", async () => {
    const res = await authPut(
      `/api/v1/jobs/${new mongoose.Types.ObjectId()}`,
    ).send({ jdRawText: "x".repeat(200_001) });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(
      res.body.error.details.map((d: { field: string }) => d.field),
    ).toContain("jdRawText");
  });

  it("job update: jdRawText exactly at the 200k cap passes validation (404, not 400)", async () => {
    const res = await authPut(
      `/api/v1/jobs/${new mongoose.Types.ObjectId()}`,
    ).send({ jdRawText: "x".repeat(200_000) });
    expect(res.status).not.toBe(400);
    expect(res.body.error?.code).not.toBe("VALIDATION_ERROR");
  });

  it("resume profile create: skills array over 200 entries is rejected", async () => {
    const skill = {
      name: "TypeScript",
      category: "frontend",
      yearsOfExperience: 3,
      proficiency: "advanced",
    };
    const res = await authPost("/api/v1/resumes/profile").send({
      versionLabel: "Master",
      skills: Array.from({ length: 201 }, () => skill),
    });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(
      res.body.error.details.map((d: { field: string }) => d.field),
    ).toContain("skills");
  });

  it("resume profile create: oversize tailoredSummary and bullet text are rejected", async () => {
    const summaryRes = await authPost("/api/v1/resumes/profile").send({
      versionLabel: "Master",
      tailoredSummary: "s".repeat(10_001),
    });
    expect(summaryRes.status).toBe(400);
    expect(
      summaryRes.body.error.details.map((d: { field: string }) => d.field),
    ).toContain("tailoredSummary");

    const bulletRes = await authPost("/api/v1/resumes/profile").send({
      versionLabel: "Master",
      experience: [
        {
          company: "Acme",
          role: "Engineer",
          startDate: "2020-01",
          description: "Did things.",
          bullets: [{ id: "b1", text: "t".repeat(2_001) }],
        },
      ],
    });
    expect(bulletRes.status).toBe(400);
    expect(bulletRes.body.error.code).toBe("VALIDATION_ERROR");
  });
});

describe("AUD-38 bounded list windows", () => {
  it("applications: default bound, explicit limit/skip, shape unchanged", async () => {
    await Application.insertMany(
      Array.from({ length: 3 }, () => ({
        userId,
        jobId: new mongoose.Types.ObjectId(),
        status: "applied",
      })),
    );

    const all = mockRes();
    await listApplications({ user: { userId }, query: {} } as any, all);
    expect(all.payload.success).toBe(true);
    expect(all.payload.data.applications).toHaveLength(3);

    const page = mockRes();
    await listApplications(
      { user: { userId }, query: { limit: "2", skip: "1" } } as any,
      page,
    );
    expect(page.payload.data.applications).toHaveLength(2);

    const tail = mockRes();
    await listApplications(
      { user: { userId }, query: { limit: "2", skip: "2" } } as any,
      tail,
    );
    expect(tail.payload.data.applications).toHaveLength(1);
  });

  it("alerts: default caps at 500; limit/skip page through; oversize limit clamps", async () => {
    await Alert.insertMany(
      Array.from({ length: 505 }, () => ({
        userId,
        canonicalJobId: new mongoose.Types.ObjectId(),
        isRead: false,
      })),
    );

    const def = mockRes();
    await listAlerts({ user: { userId }, query: {} } as any, def);
    expect(def.payload.success).toBe(true);
    expect(def.payload.data.alerts).toHaveLength(500);

    const tail = mockRes();
    await listAlerts(
      { user: { userId }, query: { limit: "10", skip: "500" } } as any,
      tail,
    );
    expect(tail.payload.data.alerts).toHaveLength(5);

    const clamped = mockRes();
    await listAlerts(
      { user: { userId }, query: { limit: "99999" } } as any,
      clamped,
    );
    expect(clamped.payload.data.alerts).toHaveLength(505);
  });

  it("resume-performance: limit/skip honoured, shape unchanged", async () => {
    await Resume.insertMany(
      Array.from({ length: 3 }, (_, i) => ({
        userId,
        version: i + 1,
        versionLabel: `v${i + 1}`,
      })),
    );

    const all = mockRes();
    await getResumePerformance({ user: { userId }, query: {} } as any, all);
    expect(all.payload.success).toBe(true);
    expect(all.payload.data.resumes).toHaveLength(3);

    const page = mockRes();
    await getResumePerformance(
      { user: { userId }, query: { limit: "1", skip: "2" } } as any,
      page,
    );
    expect(page.payload.data.resumes).toHaveLength(1);
  });

  it("answer vault listAnswers: bounded default + explicit window", async () => {
    await AnswerVault.insertMany(
      Array.from({ length: 3 }, (_, i) => ({
        userId,
        question: `Question ${i}?`,
        normalizedQuestion: `question ${i}`,
        answer: `Answer ${i}.`,
        scope: "global",
      })),
    );

    expect(await listAnswers(userId)).toHaveLength(3);
    expect(await listAnswers(userId, { limit: 2, skip: 2 })).toHaveLength(1);
    expect(await listAnswers(userId, { limit: 99999 })).toHaveLength(3);
  });
});

describe("AUD-38 indexes are declared", () => {
  function declaredIndex(
    schema: any,
    name: string,
  ): { keys: Record<string, unknown>; opts: any } {
    const found = schema.indexes().find(([, opts]: any) => opts?.name === name);
    expect(found, `index ${name}`).toBeDefined();
    const [keys, opts]: any = found;
    return { keys, opts };
  }

  it("CanonicalJob feed index {isActive, verificationState, lastSeenAt:-1}", () => {
    const { keys, opts } = declaredIndex(
      CanonicalJob.schema,
      "active_verification_lastSeen",
    );
    expect(keys).toEqual({
      isActive: 1,
      verificationState: 1,
      lastSeenAt: -1,
    });
    expect(opts.unique).not.toBe(true);
  });

  it("Application index {userId:1, updatedAt:-1}", () => {
    const { keys } = declaredIndex(Application.schema, "userId_updatedAt");
    expect(keys).toEqual({ userId: 1, updatedAt: -1 });
  });

  it("Resume index {userId:1, createdAt:-1}", () => {
    const { keys } = declaredIndex(Resume.schema, "userId_createdAt");
    expect(keys).toEqual({ userId: 1, createdAt: -1 });
  });

  it("User digest index is partial on emailDigest.enabled", () => {
    const { keys, opts } = declaredIndex(
      User.schema,
      "emailDigest_enabled_frequency",
    );
    expect(keys).toEqual({
      "emailDigest.enabled": 1,
      "emailDigest.frequency": 1,
    });
    expect(opts.partialFilterExpression).toEqual({
      "emailDigest.enabled": true,
    });
    expect(opts.unique).not.toBe(true);
  });
});
