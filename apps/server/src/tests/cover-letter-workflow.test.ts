/**
 * Cover Letter Workflow Integration Tests (#5) - direct controller calls
 * against an in-memory DB. The cover-letter service and PDF generator are
 * mocked at their module boundaries; routing/ownership logic runs for real.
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
import mongoose from "mongoose";
import { Application } from "../models/Application.model.js";
import { Job } from "../models/Job.model.js";
import { Profile } from "../models/Profile.model.js";
import { Resume } from "../models/Resume.model.js";
import { User } from "../models/User.model.js";
import { connectTestDb, disconnectTestDb } from "./helpers/test-db.js";

vi.mock("../services/cover-letter.service.js", () => ({
  generateCoverLetter: vi.fn(),
}));
vi.mock("../services/pdf-generator.service.js", () => ({
  generateCoverLetterPDF: vi.fn(),
}));

import { generateCoverLetter } from "../services/cover-letter.service.js";
import { generateCoverLetterPDF } from "../services/pdf-generator.service.js";
import {
  generateCoverLetterForApplication,
  updateCoverLetter,
  downloadCoverLetterPDF,
} from "../controllers/application.controller.js";

process.env.NODE_ENV = "test";

const mockGenerate = vi.mocked(generateCoverLetter);
const mockPdf = vi.mocked(generateCoverLetterPDF);

let testUserId: mongoose.Types.ObjectId;
let otherUserId: mongoose.Types.ObjectId;
let jobId: mongoose.Types.ObjectId;
let unparsedJobId: mongoose.Types.ObjectId;
let applicationId: mongoose.Types.ObjectId;
let resumeId: mongoose.Types.ObjectId;

function mockRes() {
  const res = {
    statusCode: 200,
    body: undefined as unknown,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: unknown) {
      this.body = payload;
      return this;
    },
  };
  return res;
}

const parsedJD = {
  summary: "Build our web platform",
  seniorityLevel: "senior",
  focusWeights: { frontend: 40, backend: 50, devops: 10, ai: 0, mobile: 0 },
  requiredSkills: ["TypeScript"],
  preferredSkills: [],
  responsibilities: ["Ship features"],
  qualifications: ["B.S. CS"],
  niceToHaves: [],
  tone: "technical",
};

beforeAll(async () => {
  await connectTestDb();
  const user = await User.create({
    email: "cover@example.com",
    passwordHash:
      "$2b$10$abcdefghijklmnopqrstuuABCDEFGHIJKLMNOPQRSTUVWXYZ012345",
    firstName: "Test",
    lastName: "Workflow",
  });
  testUserId = user._id as mongoose.Types.ObjectId;
  const other = await User.create({
    email: "cover-other@example.com",
    passwordHash:
      "$2b$10$abcdefghijklmnopqrstuuABCDEFGHIJKLMNOPQRSTUVWXYZ012345",
    firstName: "Other",
    lastName: "User",
  });
  otherUserId = other._id as mongoose.Types.ObjectId;

  const job = await Job.create({
    userId: testUserId,
    jobTitle: "Staff Engineer",
    companyName: "Acme Corp",
    status: "applied",
    jdRawText: "JD text",
    parsedJD,
  });
  jobId = job._id as mongoose.Types.ObjectId;

  const unparsed = await Job.create({
    userId: testUserId,
    jobTitle: "Backend Dev",
    companyName: "Beta LLC",
    status: "saved",
    jdRawText: "Unparsed JD text",
  });
  unparsedJobId = unparsed._id as mongoose.Types.ObjectId;

  await Profile.create({
    userId: testUserId,
    summary: "Engineer summary",
    skills: [
      {
        name: "TypeScript",
        category: "frontend",
        yearsOfExperience: 5,
        proficiency: "expert",
        isHighlighted: true,
      },
    ],
    experience: [],
    projects: [],
    education: [],
    certifications: [],
  });

  const resume = await Resume.create({
    userId: testUserId,
    jobId,
    version: 1,
    versionLabel: "Acme_Staff_v1",
    templateId: "modern",
    tailoredSummary: "Summary",
    skills: [],
    experience: [],
    projects: [],
  });
  resumeId = resume._id as mongoose.Types.ObjectId;

  const application = await Application.create({
    userId: testUserId,
    jobId,
    resumeId,
    status: "applied",
    previousStatus: [],
    timelineEvents: [],
    reminders: [],
    callbackReceived: false,
  });
  applicationId = application._id as mongoose.Types.ObjectId;
});

afterAll(async () => {
  await Application.deleteMany({ userId: testUserId });
  await Job.deleteMany({ userId: testUserId });
  await Profile.deleteMany({ userId: testUserId });
  await Resume.deleteMany({ userId: testUserId });
  await User.deleteMany({ _id: { $in: [testUserId, otherUserId] } });
  await disconnectTestDb();
});

beforeEach(() => {
  mockGenerate.mockReset();
  mockPdf.mockReset();
});

describe("cover letter workflow (#5)", () => {
  it("generates, stores, and returns the letter for the owning user", async () => {
    mockGenerate.mockResolvedValue(
      "Dear Hiring Team at Acme Corp,\n\nGenerated letter body here for the role.",
    );
    const res = mockRes();
    await generateCoverLetterForApplication(
      {
        user: { userId: testUserId.toString() },
        params: { id: applicationId.toString() },
        body: {},
      } as never,
      res as never,
    );
    expect(mockGenerate).toHaveBeenCalledTimes(1);
    const [, , calledMeta] = mockGenerate.mock.calls[0] as unknown as [
      unknown,
      unknown,
      { candidateName?: string },
    ];
    expect(calledMeta.candidateName).toBe("Test Workflow");
    expect(res.statusCode).toBe(201);
    const stored = await Application.findById(applicationId).lean().exec();
    expect(stored?.coverLetter).toContain("Generated letter body");
    expect(
      (res.body as { data: { application: { coverLetter?: string } } }).data
        .application.coverLetter,
    ).toContain("Generated letter body");
  });

  it("returns 404 for another user's application", async () => {
    const res = mockRes();
    await generateCoverLetterForApplication(
      {
        user: { userId: otherUserId.toString() },
        params: { id: applicationId.toString() },
        body: {},
      } as never,
      res as never,
    );
    expect(res.statusCode).toBe(404);
    expect(mockGenerate).not.toHaveBeenCalled();
  });

  it("returns 400 JD_NOT_PARSED when the job has no parsed JD", async () => {
    const app = await Application.create({
      userId: testUserId,
      jobId: unparsedJobId,
      status: "saved",
      previousStatus: [],
      timelineEvents: [],
      reminders: [],
      callbackReceived: false,
    });
    const res = mockRes();
    await generateCoverLetterForApplication(
      {
        user: { userId: testUserId.toString() },
        params: { id: app._id.toString() },
        body: {},
      } as never,
      res as never,
    );
    expect(res.statusCode).toBe(400);
    expect((res.body as { error: { code: string } }).error.code).toBe(
      "JD_NOT_PARSED",
    );
    expect(mockGenerate).not.toHaveBeenCalled();
    await Application.deleteOne({ _id: app._id });
  });

  it("saves inline edits via updateCoverLetter", async () => {
    const res = mockRes();
    await updateCoverLetter(
      {
        user: { userId: testUserId.toString() },
        params: { id: applicationId.toString() },
        body: { coverLetter: "Edited letter text by the user." },
      } as never,
      res as never,
    );
    expect(res.statusCode).toBe(200);
    const stored = await Application.findById(applicationId).lean().exec();
    expect(stored?.coverLetter).toBe("Edited letter text by the user.");
  });

  it("exports PDF through the linked resume's stored template", async () => {
    mockPdf.mockResolvedValue({
      pdfUrl: "data:application/pdf;base64,JVBERi0=",
    });
    const res = mockRes();
    await downloadCoverLetterPDF(
      {
        user: { userId: testUserId.toString() },
        params: { id: applicationId.toString() },
        body: {},
      } as never,
      res as never,
    );
    expect(res.statusCode).toBe(200);
    expect(mockPdf).toHaveBeenCalledTimes(1);
    const [letter, templateId, meta] = mockPdf.mock.calls[0] as unknown as [
      string,
      string,
      { companyName?: string },
    ];
    expect(letter).toBe("Edited letter text by the user.");
    expect(templateId).toBe("modern");
    expect(meta.companyName).toBe("Acme Corp");
  });

  it("returns 400 when exporting PDF before any letter exists", async () => {
    const app = await Application.create({
      userId: testUserId,
      jobId: unparsedJobId,
      status: "saved",
      previousStatus: [],
      timelineEvents: [],
      reminders: [],
      callbackReceived: false,
    });
    const res = mockRes();
    await downloadCoverLetterPDF(
      {
        user: { userId: testUserId.toString() },
        params: { id: app._id.toString() },
        body: {},
      } as never,
      res as never,
    );
    expect(res.statusCode).toBe(400);
    expect((res.body as { error: { code: string } }).error.code).toBe(
      "COVER_LETTER_NOT_FOUND",
    );
    await Application.deleteOne({ _id: app._id });
  });
});
