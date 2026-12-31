import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import express from "express";
import request from "supertest";
import PizZip from "pizzip";
import bcrypt from "bcryptjs";
import { connectTestDb, disconnectTestDb } from "./helpers/test-db.js";
import { Resume } from "../models/Resume.model.js";
import { Profile } from "../models/Profile.model.js";
import { User } from "../models/User.model.js";
import {
  upload,
  uploadResumeDocx,
  uploadResumePDF,
  docxUpload,
} from "../controllers/resume.controller.js";
import { downloadDocx } from "../controllers/resume-docx.controller.js";
import { parseDocxParagraphs } from "../services/docx-tailor.service.js";

process.env.NODE_ENV = "test";

vi.hoisted(() => {
  process.env.CLOUDINARY_CLOUD_NAME = "test-cloud";
  process.env.CLOUDINARY_API_KEY = "test-key";
  process.env.CLOUDINARY_API_SECRET = "test-secret";
});

// Cloudinary upload captured in-process: returns the bytes as a data
// URL so tests can decode exactly what would have been stored.
vi.mock("../services/pdf-generator.service.js", async (importOriginal) => {
  const original =
    await importOriginal<
      typeof import("../services/pdf-generator.service.js")
    >();
  return {
    ...original,
    uploadToCloudinary: vi.fn(async (buffer: Buffer) => {
      return `data:docx;${buffer.toString("base64")}`;
    }),
  };
});

// Deterministic parser output for the DOCX -> profile path.
vi.mock("../services/ai-provider/provider-manager.js", () => ({
  aiProviderManager: {
    generateStructuredOutput: vi.fn().mockResolvedValue({
      summary: "React engineer.",
      skills: [
        {
          name: "React",
          category: "frontend",
          yearsOfExperience: 3,
          proficiency: "advanced",
          isHighlighted: true,
        },
      ],
      experience: [
        {
          company: "Acme",
          role: "Engineer",
          startDate: "2021",
          endDate: null,
          location: "Remote",
          isCurrentRole: true,
          bullets: [{ id: "b1", text: "Built React dashboards", tags: [] }],
        },
      ],
      projects: [],
      education: [],
      certifications: [],
      links: {},
    }),
  },
}));

const DOCUMENT_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>
<w:p><w:pPr><w:pStyle w:val="Title"/></w:pPr><w:r><w:t>Alex Doe</w:t></w:r></w:p>
<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Summary</w:t></w:r></w:p>
<w:p><w:r><w:t>Built dash</w:t></w:r><w:r><w:t>boards with React</w:t></w:r></w:p>
<w:p><w:pPr><w:pStyle w:val="Heading2"/></w:pPr><w:r><w:t>Skills</w:t></w:r></w:p>
<w:p><w:r><w:t>CSS, HTML</w:t></w:r></w:p>
<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Experience</w:t></w:r></w:p>
<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr><w:r><w:t>Wrote documentation</w:t></w:r></w:p>
<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr><w:r><w:t>Built React dashboards</w:t></w:r></w:p>
<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Projects</w:t></w:r></w:p>
<w:p><w:r><w:t>CoolApp - neat app</w:t></w:r></w:p>
</w:body></w:document>`;

async function buildFixtureDocx(): Promise<Buffer> {
  const zip = new PizZip();
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/></Types>`,
  );
  zip.file("word/document.xml", DOCUMENT_XML);
  return zip.generate({
    type: "nodebuffer",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });
}

function makeApp(userId: string) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.user = { userId, email: "t@t.co" };
    next();
  });
  app.post(
    "/resumes/upload-docx",
    docxUpload.single("resume"),
    uploadResumeDocx,
  );
  app.post("/resumes/upload", upload.single("resume"), uploadResumePDF);
  app.post("/resumes/:id/docx", downloadDocx);
  return app;
}

const zeroAtsScore = {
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
};

describe("DOCX upload + tailored download (#17)", () => {
  let userId: string;
  let otherUserId: string;
  let fixture: Buffer;
  let masterUrl: string;
  const DOCX_MIME =
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

  beforeAll(async () => {
    await connectTestDb();
    const mkUser = (email: string) =>
      User.create({
        email,
        passwordHash: bcrypt.hashSync("password123", 10),
        firstName: "D",
        lastName: "X",
        emailVerified: true,
      });
    userId = String((await mkUser("docx@test.co"))._id);
    otherUserId = String((await mkUser("docx-other@test.co"))._id);

    fixture = await buildFixtureDocx();
    // AUD-12: master fetch now goes through the pinned safe fetcher
    // (loopback is correctly blocked there), so the fixture master uses
    // the production no-Cloudinary form: a base64 data URL.
    masterUrl =
      "data:application/vnd.openxmlformats-officedocument.wordprocessingml.document;base64," +
      fixture.toString("base64");
  });

  afterAll(async () => {
    await disconnectTestDb();
  });

  it("uploads a DOCX master, populates the profile, and flags sourceFormat", async () => {
    const res = await request(makeApp(userId))
      .post("/resumes/upload-docx")
      .attach("resume", fixture, {
        filename: "AlexDoe.docx",
        contentType: DOCX_MIME,
      });

    expect(res.status).toBe(201);
    expect(res.body.data.resume.sourceFormat).toBe("docx");
    expect(res.body.data.resume.isProfileResume).toBe(true);
    expect(res.body.data.docxUrl.startsWith("data:docx;")).toBe(true);

    const profile = await Profile.findOne({ userId }).lean();
    expect(profile?.skills?.[0]?.name).toBe("React");
  });

  it("rejects a non-DOCX payload as INVALID_DOCX", async () => {
    const res = await request(makeApp(userId))
      .post("/resumes/upload-docx")
      .attach("resume", Buffer.from("not a zip at all"), {
        filename: "fake.docx",
        contentType: DOCX_MIME,
      });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("INVALID_DOCX");
  });

  it("accepts a real PDF upload and rejects a non-PDF payload (AUD-12)", async () => {
    const before = await Resume.countDocuments({ userId });
    const good = Buffer.from(
      "%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n",
    );
    const okRes = await request(makeApp(userId))
      .post("/resumes/upload")
      .attach("resume", good, {
        filename: "cv.pdf",
        contentType: "application/pdf",
      });
    expect(okRes.status).toBe(201);
    expect(await Resume.countDocuments({ userId })).toBe(before + 1);

    // Mimetype/name say PDF, content does not: rejected before storage.
    const bad = await request(makeApp(userId))
      .post("/resumes/upload")
      .attach("resume", Buffer.from("<html>not a pdf</html>"), {
        filename: "fake.pdf",
        contentType: "application/pdf",
      });
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe("INVALID_PDF");
    expect(await Resume.countDocuments({ userId })).toBe(before + 1);
  });

  it("renders a tailored DOCX as a new version; master bytes untouched", async () => {
    const master = await Resume.create({
      userId,
      isProfileResume: true,
      version: 90,
      versionLabel: "AlexDoe_v90",
      docxUrl: masterUrl,
      sourceFormat: "docx",
      status: "draft",
      skills: [],
      experience: [],
      projects: [],
      sectionOrder: ["skills", "experience", "projects"],
      atsScore: zeroAtsScore,
    });
    const tailored = await Resume.create({
      userId,
      version: 91,
      versionLabel: "AlexDoe_v91",
      tailoredSummary: "Tailored summary wins deals.",
      skills: [
        {
          name: "TypeScript",
          category: "frontend",
          yearsOfExperience: 3,
          proficiency: "advanced",
          isHighlighted: false,
        },
        {
          name: "React",
          category: "frontend",
          yearsOfExperience: 3,
          proficiency: "advanced",
          isHighlighted: false,
        },
      ],
      experience: [
        {
          company: "Acme",
          role: "Engineer",
          startDate: "2021",
          endDate: null,
          location: "Remote",
          isCurrentRole: true,
          bullets: [
            { id: "b2", text: "Built React dashboards" },
            { id: "b1", text: "Wrote documentation" },
          ],
        },
      ],
      projects: [{ name: "CoolApp", description: "Neat app" }],
      sectionOrder: ["skills", "experience", "projects"],
      atsScore: zeroAtsScore,
    });

    const before = await Resume.countDocuments({ userId });
    const res = await request(makeApp(userId)).post(
      `/resumes/${tailored._id}/docx`,
    );

    expect(res.status).toBe(200);
    expect(await Resume.countDocuments({ userId })).toBe(before + 1);
    const created = await Resume.findById(res.body.data.resume._id).lean();
    expect(created?.sourceFormat).toBe("docx");
    expect(created?.versionLabel).toContain("_docx_v");
    expect(String(created?.docxUrl).startsWith("data:docx;")).toBe(true);

    const tailoredBuffer = Buffer.from(
      String(created?.docxUrl).replace("data:docx;", ""),
      "base64",
    );
    const zip = new PizZip(tailoredBuffer);
    const paras = parseDocxParagraphs(zip.files["word/document.xml"].asText());
    const texts = paras.map((p) => p.text);
    expect(texts).toContain("Tailored summary wins deals.");
    expect(texts).toContain("TypeScript, React");
    expect(texts).toContain("Built React dashboards");
    expect(texts).toContain("CoolApp - Neat app");
    // Master file was only read.
    expect(master.docxUrl).toBe(masterUrl);
  });

  it("400s when the user has no DOCX master, and 404s for other users' resumes", async () => {
    const lonely = await Resume.create({
      userId: otherUserId,
      version: 1,
      versionLabel: "lonely_v1",
      tailoredSummary: "",
      skills: [],
      experience: [],
      projects: [],
      sectionOrder: [],
      atsScore: zeroAtsScore,
    });

    const noMaster = await request(makeApp(otherUserId)).post(
      `/resumes/${lonely._id}/docx`,
    );
    expect(noMaster.status).toBe(400);
    expect(noMaster.body.error.code).toBe("NO_DOCX_MASTER");

    const foreign = await request(makeApp(userId)).post(
      `/resumes/${lonely._id}/docx`,
    );
    expect(foreign.status).toBe(404);
    expect(foreign.body.error.code).toBe("RESUME_NOT_FOUND");
  });
});
