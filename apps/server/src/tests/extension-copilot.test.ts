import {
  describe,
  it,
  expect,
  beforeAll,
  afterAll,
  beforeEach,
  vi,
} from "vitest";
import express from "express";
import request from "supertest";
import bcrypt from "bcryptjs";
import { connectTestDb, disconnectTestDb } from "./helpers/test-db.js";
import { User } from "../models/User.model.js";
import { Job } from "../models/Job.model.js";
import { Application } from "../models/Application.model.js";
import { Resume } from "../models/Resume.model.js";
import { upsertProfileFromParsed } from "../services/profile.service.js";
import { createAnswer } from "../services/answer-vault.service.js";
import { createFromExtension } from "../controllers/application-extension.controller.js";

const aiControl = vi.hoisted(() => ({ fail: false }));

vi.mock("../services/ai-provider/provider-manager.js", () => ({
  aiProviderManager: {
    generateStructuredOutput: vi.fn(async () => {
      if (aiControl.fail) throw new Error("provider down");
      return {
        answer: "AI drafted answer with enough detail to pass validation.",
      };
    }),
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

import {
  flattenAutofillProfile,
  getAutofillProfile,
  answerMatch,
  aiAnswer,
  tailoredResume,
  createVaultAnswer,
  copilotAudit,
  answerMatchSchema,
  aiAnswerSchema,
  tailoredResumeSchema,
  createVaultAnswerSchema,
  auditEventSchema,
} from "../controllers/extension-copilot.controller.js";
import { validateBody } from "../middleware/validation.js";

process.env.NODE_ENV = "test";

function makeApp(userId: string) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.user = { userId, email: "t@t.co" };
    next();
  });
  app.get("/extension/autofill-profile", getAutofillProfile);
  app.post(
    "/extension/answer-match",
    validateBody(answerMatchSchema),
    answerMatch,
  );
  app.post("/extension/ai-answer", validateBody(aiAnswerSchema), aiAnswer);
  app.post(
    "/extension/tailored-resume",
    validateBody(tailoredResumeSchema),
    tailoredResume,
  );
  app.post(
    "/extension/answers",
    validateBody(createVaultAnswerSchema),
    createVaultAnswer,
  );
  app.post("/extension/audit", validateBody(auditEventSchema), copilotAudit);
  app.post("/applications/from-extension", createFromExtension);
  return app;
}

async function makeUser(key: string): Promise<string> {
  const u = await User.create({
    email: `cop-${key}@test.co`,
    passwordHash: bcrypt.hashSync("password123", 10),
    firstName: "Ada",
    lastName: key,
    emailVerified: true,
  });
  return String(u._id);
}

async function seedProfile(userId: string): Promise<void> {
  await upsertProfileFromParsed(userId, {
    summary: "Frontend engineer. I build dashboards.",
    skills: [
      {
        name: "React",
        category: "frontend",
        yearsOfExperience: 4,
        proficiency: "advanced",
        isHighlighted: true,
      },
    ],
    experience: [
      {
        company: "Acme",
        role: "Senior Engineer",
        startDate: "2021",
        endDate: null,
        location: "Remote",
        isCurrentRole: true,
        description: "",
        bullets: [],
      },
    ],
    projects: [],
    education: [],
    certifications: [],
    links: {
      linkedin: "https://linkedin.com/in/ada",
      github: "https://github.com/ada",
    },
  } as never);
}

const parsedJDStub = {
  summary: "Frontend role",
  seniorityLevel: "senior" as const,
  focusWeights: { frontend: 80, backend: 0, devops: 0, ai: 0, mobile: 0 },
  requiredSkills: ["React"],
  preferredSkills: [],
  responsibilities: [],
  qualifications: [],
  niceToHaves: [],
  tone: "technical" as const,
};

async function seedJob(
  userId: string,
  parsedJD: unknown = parsedJDStub,
): Promise<string> {
  const job = await Job.create({
    userId,
    companyName: "Acme Corp",
    jobTitle: "Senior Frontend Engineer",
    location: "Remote",
    workType: "remote",
    employmentType: "full-time",
    jdRawText: "Build dashboards with React and TypeScript.",
    status: "saved",
    parsedJD,
  });
  return String(job._id);
}

describe("extension copilot API (#14)", () => {
  let userA = "";
  let userB = "";
  let jobId = "";

  beforeAll(async () => {
    await connectTestDb();
    userA = await makeUser("a");
    userB = await makeUser("b");
    await seedProfile(userA);
    jobId = await seedJob(userA);
  });

  afterAll(async () => {
    await disconnectTestDb();
  });

  beforeEach(() => {
    aiControl.fail = false;
  });

  it("flattenAutofillProfile maps links/headline/skills and never invents phone/location", () => {
    const flat = flattenAutofillProfile(
      { firstName: "Ada", lastName: "Lovelace", email: "ada@example.com" },
      {
        summary: "Engineer",
        skills: [{ name: "React" } as never],
        experience: [
          {
            role: "Senior Engineer",
            company: "Acme",
            isCurrentRole: true,
          } as never,
        ],
        links: { linkedin: "https://linkedin.com/in/ada" },
        dateOfBirth: "1990-05-17",
      },
    );
    expect(flat.phone).toBeNull();
    expect(flat.location).toBeNull();
    expect(flat.headline).toBe("Senior Engineer at Acme");
    expect(flat.linkedinUrl).toContain("linkedin.com");
    expect(flat.skills).toEqual(["React"]);
    expect(flat.dateOfBirth).toBe("1990-05-17");
    expect(flat.fullName).toBe("Ada Lovelace");
  });

  it("GET autofill-profile returns the flattened payload for the api-key user", async () => {
    const res = await request(makeApp(userA)).get(
      "/extension/autofill-profile",
    );
    expect(res.status).toBe(200);
    expect(res.body.data.email).toBe("cop-a@test.co");
    expect(res.body.data.headline).toContain("Acme");
    expect(res.body.data.phone).toBeNull();
  });

  it("answer-match reuses vault entries with provenance; miss returns null", async () => {
    await createAnswer(userA, {
      question: "Why do you want to join us?",
      answer: "Because of the mission.",
    });
    const app = makeApp(userA);
    const hit = await request(app).post("/extension/answer-match").send({
      question: "Why do you want to apply here?",
    });
    expect(hit.body.data.match.answer).toBe("Because of the mission.");
    expect(hit.body.data.match.scope).toBe("global");
    const miss = await request(app).post("/extension/answer-match").send({
      question: "What are your hobbies?",
    });
    expect(miss.body.data.match).toBeNull();
  });

  it("ai-answer: vault hit wins, AI second, template on provider failure", async () => {
    const app = makeApp(userA);
    const vaultHit = await request(app).post("/extension/ai-answer").send({
      question: "Why do you want to apply here?",
    });
    expect(vaultHit.body.data.source).toBe("vault");

    const aiHit = await request(app).post("/extension/ai-answer").send({
      question: "Tell me about a challenging project you led?",
      jobId,
    });
    expect(aiHit.body.data.source).toBe("ai");
    expect(aiHit.body.data.answer).toContain("AI drafted answer");

    aiControl.fail = true;
    const fallback = await request(app).post("/extension/ai-answer").send({
      question: "Tell me about a challenging project you led?",
      jobId,
    });
    expect(fallback.body.data.source).toBe("template");
    expect(fallback.body.data.answer).toContain("React");
  });

  it("dateOfBirth survives a resume-upload profile upsert and surfaces in autofill payload", async () => {
    const { Profile } = await import("../models/Profile.model.js");
    await Profile.updateOne(
      { userId: userA },
      { $set: { dateOfBirth: "1988-01-02" } },
    );
    await seedProfile(userA); // simulates PDF/DOCX upload re-populating the profile
    const res = await request(makeApp(userA)).get(
      "/extension/autofill-profile",
    );
    expect(res.body.data.dateOfBirth).toBe("1988-01-02");
  });

  it("ai-answer allows date-of-birth questions (owner decision 2026-12-30)", async () => {
    const res = await request(makeApp(userA))
      .post("/extension/ai-answer")
      .send({
        question: "What is your date of birth?",
      });
    expect(res.status).toBe(200);
    expect(res.body.data.source).toBe("ai");
  });

  it("ai-answer refuses denylist-class questions outright", async () => {
    const res = await request(makeApp(userA))
      .post("/extension/ai-answer")
      .send({
        question: "What is your salary expectation?",
      });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VAULT_SENSITIVE_FIELD");
  });

  it("tailored-resume returns existing PDF as base64", async () => {
    await Resume.create({
      userId: userA,
      jobId,
      version: 1,
      versionLabel: "Acme_v1",
      tailoredSummary: "",
      skills: [],
      experience: [],
      projects: [],
      sectionOrder: [],
      atsScore: {
        overallScore: 0,
        keywordMatchScore: 0,
        semanticMatchScore: 0,
        sectionCompletenessScore: 0,
        formatScore: 0,
        breakdown: {
          matchedSkills: [],
          missingSkills: [],
          weakSkills: [],
          actionItems: [],
        },
      },
      status: "generated",
    });
    const res = await request(makeApp(userA))
      .post("/extension/tailored-resume")
      .send({ jobId });
    expect(res.status).toBe(200);
    expect(res.body.data.filename).toContain("Acme_v1");
    expect(Buffer.from(res.body.data.contentBase64, "base64").toString()).toBe(
      "pdf-bytes-stub",
    );
  });

  it("tailored-resume generates via tailor path when missing; parses JD first when needed", async () => {
    const rawJobId = await seedJob(userA, null);
    const res = await request(makeApp(userA))
      .post("/extension/tailored-resume")
      .send({ jobId: rawJobId });
    expect(res.status).toBe(200);
    const savedJob = await Job.findById(rawJobId).lean().exec();
    expect(savedJob?.parsedJD?.summary).toBe("Parsed summary");
    const created = await Resume.findOne({ userId: userA, jobId: rawJobId })
      .lean()
      .exec();
    expect(created?.versionLabel).toContain("_v1");

    const unknown = await request(makeApp(userA))
      .post("/extension/tailored-resume")
      .send({ jobId: "000000000000000000000000" });
    expect(unknown.status).toBe(404);
  });

  it("extension answers write goes through the denylist (learn-on-correction)", async () => {
    const app = makeApp(userA);
    const ok = await request(app).post("/extension/answers").send({
      question: "Are you willing to relocate?",
      answer: "Yes, open to relocate.",
    });
    expect(ok.status).toBe(201);
    expect(ok.body.data.source).toBe("correction");
    const denied = await request(app).post("/extension/answers").send({
      question: "What is your passport number?",
      answer: "X123456",
    });
    expect(denied.status).toBe(400);
    expect(denied.body.error.code).toBe("VAULT_SENSITIVE_FIELD");
  });

  it("audit events are accepted and recorded", async () => {
    const res = await request(makeApp(userA))
      .post("/extension/audit")
      .send({
        event: "stopped_before_submit",
        jobId,
        platform: "greenhouse",
        details: { fieldsFilled: 7 },
      });
    expect(res.status).toBe(200);
    expect(res.body.data.recorded).toBe(true);
  });

  it("intent=saved captures the job without creating an application; omitted intent stays applied", async () => {
    const app = makeApp(userB);
    const draft = {
      platform: "linkedin",
      sourceUrl: "https://www.linkedin.com/jobs/view/123",
      companyName: "SavedCo",
      jobTitle: "Backend Engineer",
      jdRawText: "Build APIs.",
      detectedAt: new Date().toISOString(),
    };
    const saved = await request(app)
      .post("/applications/from-extension")
      .send({
        ...draft,
        intent: "saved",
      });
    expect(saved.status).toBe(201);
    expect(saved.body.data.applicationId).toBeNull();
    expect(saved.body.data.intent).toBe("saved");
    expect(
      await Application.findOne({ userId: userB, jobId: saved.body.data.jobId })
        .lean()
        .exec(),
    ).toBeNull();
    const job = await Job.findById(saved.body.data.jobId).lean().exec();
    expect(job?.status).toBe("saved");

    const applied = await request(app)
      .post("/applications/from-extension")
      .send({
        ...draft,
        sourceUrl: "https://www.linkedin.com/jobs/view/456",
        companyName: "AppliedCo",
      });
    expect(applied.body.data.intent).toBe("applied");
    expect(applied.body.data.applicationCreated).toBe(true);
  });
});
