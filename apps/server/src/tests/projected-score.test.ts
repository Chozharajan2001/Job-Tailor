import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import express from "express";
import request from "supertest";
import bcrypt from "bcryptjs";
import { connectTestDb, disconnectTestDb } from "./helpers/test-db.js";
import { Job } from "../models/Job.model.js";
import { Resume } from "../models/Resume.model.js";
import { User } from "../models/User.model.js";
import { projectedScore } from "../controllers/resume-projected.controller.js";
import { projectedRateLimiter } from "../routes/resume.routes.js";
import { scoreATS } from "../services/ats-scoring.service.js";
import { scoreCache } from "../services/score-cache.js";
import { aiProviderManager } from "../services/ai-provider/provider-manager.js";

process.env.NODE_ENV = "test";

// Deterministic semantic phase (non-degraded, so the cache WOULD store
// if the endpoint touched it - making the no-cache assertion real).
vi.mock("../services/ai-provider/provider-manager.js", () => ({
  aiProviderManager: {
    generateStructuredOutput: vi
      .fn()
      .mockResolvedValue({ score: 80, reasoning: "strong match" }),
  },
}));

const mockedSemantic = vi.mocked(aiProviderManager.generateStructuredOutput);

const parsedJD = {
  summary: "Frontend platform role",
  seniorityLevel: "mid",
  focusWeights: { frontend: 100, backend: 0, devops: 0, ai: 0, mobile: 0 },
  requiredSkills: ["React", "TypeScript"],
  preferredSkills: [],
  responsibilities: [],
  qualifications: [],
  niceToHaves: [],
  tone: "technical",
};

const content = {
  tailoredSummary: "Built React.js dashboards and TS tooling.",
  skills: [
    {
      name: "React.js",
      category: "frontend",
      yearsOfExperience: 2,
      proficiency: "advanced",
      isHighlighted: false,
    },
  ],
  experience: [
    {
      company: "Beta",
      role: "FE",
      startDate: "2023",
      endDate: null,
      location: "Remote",
      isCurrentRole: true,
      bullets: [
        { id: "b1", text: "Shipped React.js component library.", tags: [] },
      ],
    },
  ],
  projects: [],
};

function makeApp(userId: string, withLimiter = false) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.user = { userId, email: "t@t.co" };
    next();
  });
  if (withLimiter) {
    app.post("/resumes/projected-score", projectedRateLimiter, projectedScore);
  } else {
    app.post("/resumes/projected-score", projectedScore);
  }
  return app;
}

describe("POST /resumes/projected-score (#18)", () => {
  let userId: string;
  let otherUserId: string;
  let jobId: string;
  let unparsedJobId: string;

  beforeAll(async () => {
    await connectTestDb();
    const mkUser = (email: string) =>
      User.create({
        email,
        passwordHash: bcrypt.hashSync("password123", 10),
        firstName: "P",
        lastName: "S",
        emailVerified: true,
      });
    const u = await mkUser("projected@test.co");
    const other = await mkUser("projected-other@test.co");
    userId = String(u._id);
    otherUserId = String(other._id);

    const job = await Job.create({
      userId: u._id,
      companyName: "Beta",
      jobTitle: "Frontend Engineer",
      jdRawText: "Build React.js dashboards and TS tooling at scale.",
      parsedJD,
    });
    jobId = String(job._id);

    const unparsed = await Job.create({
      userId: u._id,
      companyName: "Beta",
      jobTitle: "Unparsed Role",
      jdRawText: "Some raw description text here.",
    });
    unparsedJobId = String(unparsed._id);
  });

  afterAll(async () => {
    await disconnectTestDb();
  });

  it("golden: projected score equals a direct scoreATS run on the same content", async () => {
    const direct = await scoreATS(
      {
        summary: content.tailoredSummary,
        skills: content.skills,
        experience: content.experience,
        projects: content.projects,
      } as never,
      parsedJD as never,
    );

    const res = await request(makeApp(userId))
      .post("/resumes/projected-score")
      .send({ jobId, ...content });

    expect(res.status).toBe(200);
    expect(res.body.data.projected.overallScore).toBe(direct.overallScore);
    expect(res.body.data.projected.engineVersion).toBe(2);
    expect(res.body.data.projected.breakdown.missingSkills).toEqual(
      direct.breakdown.missingSkills,
    );
  });

  it("persists nothing and does not touch the score cache", async () => {
    scoreCache.clear();
    const resumesBefore = await Resume.countDocuments({ userId });

    const res = await request(makeApp(userId))
      .post("/resumes/projected-score")
      .send({ jobId, ...content });

    expect(res.status).toBe(200);
    // Semantic mock resolves -> a caching caller WOULD have stored this.
    expect(mockedSemantic).toHaveBeenCalled();
    expect(scoreCache.size).toBe(0);
    expect(await Resume.countDocuments({ userId })).toBe(resumesBefore);
  });

  it("404s for another user's job and 400s when the JD is unparsed", async () => {
    const other = await request(makeApp(otherUserId))
      .post("/resumes/projected-score")
      .send({ jobId, ...content });
    expect(other.status).toBe(404);
    expect(other.body.error.code).toBe("JOB_NOT_FOUND");

    const unparsed = await request(makeApp(userId))
      .post("/resumes/projected-score")
      .send({ jobId: unparsedJobId, ...content });
    expect(unparsed.status).toBe(400);
    expect(unparsed.body.error.code).toBe("JD_NOT_PARSED");
  });

  it("rate-limits burst projection calls (429)", async () => {
    const app = makeApp(userId, true);
    let lastStatus = 0;
    for (let i = 0; i < 61; i++) {
      const res = await request(app)
        .post("/resumes/projected-score")
        .send({ jobId, ...content });
      lastStatus = res.status;
    }
    expect(lastStatus).toBe(429);
  });
});
