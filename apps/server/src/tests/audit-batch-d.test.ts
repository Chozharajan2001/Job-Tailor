/**
 * AUD-05 / AUD-11 / AUD-31 regression tests (audit 2026-12-31, Batch D slice 1).
 *
 * - AUD-05: referral click tracking was a 302 open redirect for any
 *   tracking-token holder (unsigned ?url=, http allowed). Targets are
 *   now HMAC-signed over {token, url} and https-only; unsigned,
 *   tampered, mismatched, or http targets 404 like an unknown token.
 * - AUD-11: the extension audit endpoint spread user `details` last,
 *   letting callers override userId/jobId/platform and spoof
 *   ip/userAgent; audit-logger also wrote via console.log. Details are
 *   now namespaced under details:{...} with reserved keys stripped,
 *   server-derived fields win, and output goes through Pino.
 * - AUD-31: createJob persisted any attachedResumeId unchecked; it now
 *   owner-verifies like attachResumeToJob (404 RESUME_NOT_FOUND).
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
import express from "express";
import request from "supertest";
import bcrypt from "bcryptjs";
import { connectTestDb, disconnectTestDb } from "./helpers/test-db.js";

vi.mock("../services/ai-provider/provider-manager.js", () => ({
  aiProviderManager: {
    generateStructuredOutput: vi.fn(async () => ({
      classification: "question",
    })),
  },
}));

vi.mock("../services/jd-parser.service.js", () => ({
  parseJD: vi.fn(async () => ({})),
}));

vi.mock("../services/resume-tailor.service.js", () => ({
  tailorResume: vi.fn(async () => ({})),
}));

vi.mock("../services/pdf-generator.service.js", async (importOriginal) => {
  const original =
    await importOriginal<
      typeof import("../services/pdf-generator.service.js")
    >();
  return {
    ...original,
    generateResumePdfBuffer: vi.fn(async () => Buffer.from("pdf-stub")),
  };
});

import { User } from "../models/User.model.js";
import { Job } from "../models/Job.model.js";
import { Resume } from "../models/Resume.model.js";
import { ReferralContact } from "../models/ReferralContact.model.js";
import { ReferralOutreach } from "../models/ReferralOutreach.model.js";
import { AuditLog } from "../models/AuditLog.model.js";
import {
  trackClick,
  trackOpen,
} from "../controllers/referral-track.controller.js";
import {
  buildTrackedHtml,
  isHttpsRedirectTarget,
  signReferralClickTarget,
  verifyReferralClickSignature,
} from "../services/gmail-outreach.service.js";
import {
  copilotAudit,
  auditEventSchema,
  sanitizeCopilotAuditDetails,
} from "../controllers/extension-copilot.controller.js";
import { createJob } from "../controllers/job.controller.js";
import { auditLogger } from "../services/audit-logger.service.js";
import { validateBody } from "../middleware/validation.js";

process.env.NODE_ENV = "test";

async function makeUser(key: string): Promise<string> {
  const u = await User.create({
    email: `batchd-${key}@test.co`,
    passwordHash: bcrypt.hashSync("password123", 10),
    firstName: "Batch",
    lastName: key,
    emailVerified: true,
  });
  return String(u._id);
}

async function makeResume(userId: string): Promise<string> {
  const resume = await Resume.create({
    userId,
    version: 1,
    versionLabel: "v1",
    filename: "resume.pdf",
    rawText: "Experienced engineer skills here.",
    parsedContent: {
      summary: "Engineer",
      skills: [],
      experience: [],
      projects: [],
      education: [],
      certifications: [],
      links: {},
    },
  });
  return String(resume._id);
}

function makeTrackApp() {
  const app = express();
  app.use(express.json());
  app.get("/referral-track/open/:token", trackOpen);
  app.get("/referral-track/click/:token", trackClick);
  return app;
}

function makeAuditApp(userId: string) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.user = { userId, email: "batchd@test.co" };
    next();
  });
  app.post("/extension/audit", validateBody(auditEventSchema), copilotAudit);
  return app;
}

async function invokeCreateJob(
  userId: string,
  body: Record<string, unknown>,
): Promise<{ statusCode: number; payload: any }> {
  let statusCode = 200;
  let payload: any = null;
  const req = { user: { userId }, body } as any;
  const res = {
    status(code: number) {
      statusCode = code;
      return res;
    },
    json(data: unknown) {
      payload = data;
      return res;
    },
  } as any;
  await createJob(req, res);
  return { statusCode, payload };
}

const jobBody = (extra: Record<string, unknown> = {}) => ({
  companyName: "BatchD Corp",
  jobTitle: "Engineer",
  jdRawText: "We are looking for a Node.js developer for this role.",
  ...extra,
});

describe("AUD-05 referral click signing", () => {
  let userA = "";
  let outreachSeq = 0;

  beforeAll(async () => {
    await connectTestDb();
    userA = await makeUser("a");
  });

  afterAll(async () => {
    await disconnectTestDb();
  });

  async function makeOutreach(): Promise<string> {
    outreachSeq += 1;
    const contact = await ReferralContact.create({
      userId: userA,
      firstName: "Priya",
    });
    const token = `batchd-token-${outreachSeq}`;
    await ReferralOutreach.create({
      userId: userA,
      contactId: contact._id,
      status: "sent",
      subject: "Hello",
      body: "See https://example.com/role",
      trackingToken: token,
    });
    return token;
  }

  function clickUrl(token: string, url: string, sig?: string): string {
    const s = sig ? `&sig=${encodeURIComponent(sig)}` : "";
    return `/referral-track/click/${token}?url=${encodeURIComponent(url)}${s}`;
  }

  it("signed https target redirects 302 and records exactly one click", async () => {
    const app = makeTrackApp();
    const token = await makeOutreach();
    const target = "https://example.com/role?id=1";
    const res = await request(app).get(
      clickUrl(token, target, signReferralClickTarget(token, target)),
    );
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe(target);
    const saved = await ReferralOutreach.findOne({ trackingToken: token })
      .lean()
      .exec();
    expect(saved?.clickCount).toBe(1);
  });

  it("unsigned (old-style) link 404s and records no click", async () => {
    const app = makeTrackApp();
    const token = await makeOutreach();
    const res = await request(app).get(
      clickUrl(token, "https://example.com/role"),
    );
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("TRACKING_NOT_FOUND");
    const saved = await ReferralOutreach.findOne({ trackingToken: token })
      .lean()
      .exec();
    expect(saved?.clickCount ?? 0).toBe(0);
  });

  it("tampered url with a sig for another url 404s (no open redirect)", async () => {
    const app = makeTrackApp();
    const token = await makeOutreach();
    const sig = signReferralClickTarget(token, "https://example.com/legit");
    const res = await request(app).get(
      clickUrl(token, "https://evil.example/phish", sig),
    );
    expect(res.status).toBe(404);
    expect(res.headers.location).toBeUndefined();
  });

  it("sig minted for a different token does not validate here", async () => {
    const app = makeTrackApp();
    const token = await makeOutreach();
    const target = "https://example.com/role";
    const foreignSig = signReferralClickTarget("other-token", target);
    const res = await request(app).get(clickUrl(token, target, foreignSig));
    expect(res.status).toBe(404);
  });

  it("correctly signed http target still 404s (https-only)", async () => {
    const app = makeTrackApp();
    const token = await makeOutreach();
    const target = "http://example.com/role";
    const res = await request(app).get(
      clickUrl(token, target, signReferralClickTarget(token, target)),
    );
    expect(res.status).toBe(404);
    expect(res.headers.location).toBeUndefined();
  });

  it("validly signed link for an unknown token still 404s", async () => {
    const app = makeTrackApp();
    const target = "https://example.com/role";
    const res = await request(app).get(
      clickUrl(
        "no-such-token",
        target,
        signReferralClickTarget("no-such-token", target),
      ),
    );
    expect(res.status).toBe(404);
  });

  it("buildTrackedHtml signs https links, leaves http plain, verify round-trips", () => {
    const html = buildTrackedHtml(
      "See https://example.com/role and http://example.com/legacy",
      "tok-batchd",
      "https://api.example.com",
    );
    expect(html).toContain(
      `/api/v1/referral-track/click/tok-batchd?url=https%3A%2F%2Fexample.com%2Frole&sig=${signReferralClickTarget(
        "tok-batchd",
        "https://example.com/role",
      )}`,
    );
    // http link is not wrapped into a (doomed) tracked redirect.
    expect(html).not.toContain("url=http%3A%2F%2Fexample.com%2Flegacy");
    const sig = signReferralClickTarget(
      "tok-batchd",
      "https://example.com/role",
    );
    expect(
      verifyReferralClickSignature(
        "tok-batchd",
        "https://example.com/role",
        sig,
      ),
    ).toBe(true);
    expect(
      verifyReferralClickSignature(
        "tok-batchd",
        "https://example.com/other",
        sig,
      ),
    ).toBe(false);
    expect(
      verifyReferralClickSignature(
        "tok-batchd",
        "https://example.com/role",
        "",
      ),
    ).toBe(false);
    expect(isHttpsRedirectTarget("https://example.com/x")).toBe(true);
    expect(isHttpsRedirectTarget("http://example.com/x")).toBe(false);
    expect(isHttpsRedirectTarget("https://exa mple.com/x")).toBe(false);
    expect(isHttpsRedirectTarget("//example.com/x")).toBe(false);
  });

  it("open beacon is unchanged: gif for known and unknown tokens", async () => {
    const app = makeTrackApp();
    const token = await makeOutreach();
    const known = await request(app).get(`/referral-track/open/${token}`);
    expect(known.status).toBe(200);
    expect(known.headers["content-type"]).toContain("image/gif");
    const unknown = await request(app).get("/referral-track/open/nope-token");
    expect(unknown.status).toBe(200);
    expect(unknown.headers["content-type"]).toContain("image/gif");
  });
});

describe("AUD-11 audit-log injection", () => {
  let userA = "";

  beforeAll(async () => {
    await connectTestDb();
    userA = await makeUser("audit");
  });

  afterAll(async () => {
    await disconnectTestDb();
  });

  beforeEach(async () => {
    await AuditLog.deleteMany({});
  });

  it("sanitizeCopilotAuditDetails strips reserved keys, keeps the rest", () => {
    expect(
      sanitizeCopilotAuditDetails({
        userId: "victim",
        jobId: "fake",
        platform: "evil",
        event: "login",
        ip: "1.2.3.4",
        userAgent: "spoofed",
        fieldsFilled: 7,
        note: "ok",
      }),
    ).toEqual({ fieldsFilled: 7, note: "ok" });
    expect(sanitizeCopilotAuditDetails(undefined)).toEqual({});
  });

  it("endpoint namespaces details and server fields always win", async () => {
    const res = await request(makeAuditApp(userA))
      .post("/extension/audit")
      .set("User-Agent", "batchd-agent/1.0")
      .send({
        event: "stopped_before_submit",
        jobId: "real-job-1",
        platform: "greenhouse",
        details: {
          userId: "victim-user",
          jobId: "forged-job",
          platform: "evil-platform",
          event: "LOGIN_SUCCESS",
          ip: "203.0.113.99",
          userAgent: "spoofed-agent",
          fieldsFilled: 7,
          note: "ok",
        },
      });
    expect(res.status).toBe(200);

    // persist() is fire-and-forget; poll briefly for the record.
    let saved: any = null;
    for (let i = 0; i < 40 && !saved; i += 1) {
      saved = await AuditLog.findOne({
        eventType: "EXTENSION_COPILOT_EVENT",
      })
        .sort({ timestamp: -1 })
        .lean()
        .exec();
      if (!saved) await new Promise((r) => setTimeout(r, 50));
    }
    expect(saved).toBeTruthy();
    expect(saved.data.userId).toBe(userA);
    expect(saved.data.copilotEvent).toBe("stopped_before_submit");
    expect(saved.data.jobId).toBe("real-job-1");
    expect(saved.data.platform).toBe("greenhouse");
    expect(saved.data.ip).not.toBe("203.0.113.99");
    expect(saved.data.userAgent).toBe("batchd-agent/1.0");
    expect(saved.data.fieldsFilled).toBeUndefined();
    expect(saved.data.details).toEqual({ fieldsFilled: 7, note: "ok" });
  });

  it("auditLogger emits through Pino, never console.log/console.error", () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      auditLogger.loginSuccess({
        userId: userA,
        ip: "127.0.0.1",
        userAgent: "vitest",
      });
      expect(logSpy).not.toHaveBeenCalled();
      expect(errSpy).not.toHaveBeenCalled();
    } finally {
      logSpy.mockRestore();
      errSpy.mockRestore();
    }
  });
});

describe("AUD-31 createJob attachedResumeId owner check", () => {
  let userA = "";
  let userB = "";
  let ownResumeId = "";
  let foreignResumeId = "";
  let seq = 0;

  beforeAll(async () => {
    await connectTestDb();
    userA = await makeUser("owner");
    userB = await makeUser("other");
    ownResumeId = await makeResume(userA);
    foreignResumeId = await makeResume(userB);
  });

  afterAll(async () => {
    await disconnectTestDb();
  });

  function uniqueBody(extra: Record<string, unknown> = {}) {
    seq += 1;
    return jobBody({ companyName: `BatchD-${seq} Corp`, ...extra });
  }

  it("rejects another user's attachedResumeId with 404 and creates no job", async () => {
    const body = uniqueBody({ attachedResumeId: foreignResumeId });
    const { statusCode, payload } = await invokeCreateJob(userA, body);
    expect(statusCode).toBe(404);
    expect(payload.error.code).toBe("RESUME_NOT_FOUND");
    const count = await Job.countDocuments({
      companyName: body.companyName,
    }).exec();
    expect(count).toBe(0);
  });

  it("accepts the caller's own attachedResumeId", async () => {
    const body = uniqueBody({ attachedResumeId: ownResumeId });
    const { statusCode, payload } = await invokeCreateJob(userA, body);
    expect(statusCode).toBe(201);
    expect(String(payload.data.job.attachedResumeId)).toBe(ownResumeId);
  });

  it("rejects a malformed attachedResumeId with 404, not a 500", async () => {
    const body = uniqueBody({ attachedResumeId: "not-an-object-id" });
    const { statusCode, payload } = await invokeCreateJob(userA, body);
    expect(statusCode).toBe(404);
    expect(payload.error.code).toBe("RESUME_NOT_FOUND");
  });

  it("still creates a job when no attachedResumeId is supplied", async () => {
    const body = uniqueBody();
    const { statusCode, payload } = await invokeCreateJob(userA, body);
    expect(statusCode).toBe(201);
    expect(payload.data.job.attachedResumeId ?? null).toBeNull();
  });
});
