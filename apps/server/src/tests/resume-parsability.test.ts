import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import express from "express";
import request from "supertest";
import bcrypt from "bcryptjs";
import { connectTestDb, disconnectTestDb } from "./helpers/test-db.js";
import { Resume } from "../models/Resume.model.js";
import { User } from "../models/User.model.js";
import { parsabilityCheck } from "../controllers/resume-parsability.controller.js";
import { generateResumePdfBuffer } from "../services/pdf-generator.service.js";

process.env.NODE_ENV = "test";

// Mock ONLY the PDF rendering boundary (Puppeteer). Extraction runs for
// real through pdf-parse against a hand-built minimal PDF, so this is a
// genuine generate-bytes -> parse-back -> verify loop, hermetically.
vi.mock("../services/pdf-generator.service.js", () => ({
  generateResumePdfBuffer: vi.fn(),
}));

const mockedGenerate = vi.mocked(generateResumePdfBuffer);

/** Build a minimal valid single-page PDF whose text layer is `lines`. */
function buildPdf(lines: string[]): Buffer {
  const esc = (s: string) =>
    s.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
  const content = lines
    .map((l, i) => `BT /F1 12 Tf 72 ${740 - i * 18} Td (${esc(l)}) Tj ET`)
    .join("\n");
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [];
  objs.forEach((body, i) => {
    offsets[i] = Buffer.byteLength(pdf);
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xrefPos = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) {
    pdf += `${String(off).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;
  return Buffer.from(pdf, "utf8");
}

function makeApp(userId: string) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.user = { userId, email: "t@t.co" };
    next();
  });
  app.post("/resumes/:id/parsability-check", parsabilityCheck);
  return app;
}

describe("POST /resumes/:id/parsability-check (#9)", () => {
  let userId: string;
  let resumeId: string;

  beforeAll(async () => {
    await connectTestDb();
    const u = await User.create({
      email: "parsability@test.co",
      passwordHash: bcrypt.hashSync("password123", 10),
      firstName: "P",
      lastName: "C",
      emailVerified: true,
    });
    userId = String(u._id);
    const resume = await Resume.create({
      userId: u._id,
      version: 1,
      versionLabel: "v1-parsability",
      tailoredSummary: "Built dashboards.",
      skills: [
        {
          name: "React",
          category: "frontend",
          yearsOfExperience: 4,
          proficiency: "advanced",
        },
        {
          name: "TypeScript",
          category: "frontend",
          yearsOfExperience: 3,
          proficiency: "advanced",
        },
      ],
      experience: [
        {
          company: "Acme",
          role: "Senior Dev",
          startDate: "2020",
          endDate: null,
          location: "Remote",
          isCurrentRole: true,
          bullets: [{ id: "b1", text: "Shipped dashboards.", tags: [] }],
        },
      ],
      projects: [
        { name: "CoolApp", description: "A neat app", techStack: ["React"] },
      ],
      atsScore: {
        overallScore: 42,
        keywordMatchScore: 40,
        semanticMatchScore: 0,
        sectionCompletenessScore: 50,
        formatScore: 60,
        breakdown: {
          matchedSkills: [],
          missingSkills: [],
          weakSkills: [],
          actionItems: [],
        },
      },
    });
    resumeId = String(resume._id);
  });

  afterAll(async () => {
    await disconnectTestDb();
  });

  it("verifies a fully-parsable export and stores the result without touching the score", async () => {
    mockedGenerate.mockResolvedValue(
      buildPdf([
        "JobTailor Resume",
        "Skills",
        "React TypeScript",
        "Experience",
        "Senior Dev",
        "Acme",
        "Projects",
        "CoolApp",
      ]),
    );
    const res = await request(makeApp(userId)).post(
      `/resumes/${resumeId}/parsability-check`,
    );
    expect(res.status).toBe(200);
    expect(res.body.data.parsability.verified).toBe(true);
    expect(res.body.data.parsability.skillsFound).toBe(2);
    expect(res.body.data.parsability.skillsTotal).toBe(2);
    expect(res.body.data.parsability.issues).toEqual([]);

    const stored = await Resume.findById(resumeId);
    expect(stored?.atsScore?.parsability?.verified).toBe(true);
    expect(stored?.atsScore?.parsability?.checkedAt).toBeInstanceOf(Date);
    expect(stored?.atsScore?.overallScore).toBe(42);
  });

  it("flags missing skills/sections by name when extraction loses them", async () => {
    mockedGenerate.mockResolvedValue(
      buildPdf(["Skills", "React", "Experience", "Senior Dev Acme"]),
    );
    const res = await request(makeApp(userId)).post(
      `/resumes/${resumeId}/parsability-check`,
    );
    expect(res.status).toBe(200);
    expect(res.body.data.parsability.verified).toBe(false);
    expect(res.body.data.parsability.issues).toContain(
      'Skill "TypeScript" not found in extracted PDF text.',
    );
    expect(res.body.data.parsability.sectionsMissing).toContain("Projects");
  });

  it("404s for another user's resume", async () => {
    mockedGenerate.mockResolvedValue(buildPdf(["Skills"]));
    const res = await request(makeApp("507f1f77bcf86cd799439011")).post(
      `/resumes/${resumeId}/parsability-check`,
    );
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("RESUME_NOT_FOUND");
  });

  it("500s cleanly when PDF generation fails", async () => {
    mockedGenerate.mockRejectedValue(new Error("chromium missing"));
    const res = await request(makeApp(userId)).post(
      `/resumes/${resumeId}/parsability-check`,
    );
    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe("PARSABILITY_CHECK_FAILED");
  });
});
