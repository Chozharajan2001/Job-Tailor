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
import PizZip from "pizzip";
import bcrypt from "bcryptjs";
import { connectTestDb, disconnectTestDb } from "./helpers/test-db.js";
import { User } from "../models/User.model.js";
import { Profile } from "../models/Profile.model.js";
import { Resume } from "../models/Resume.model.js";

vi.hoisted(() => {
  process.env.GOOGLE_TOKEN_ENCRYPTION_KEY = "aa".repeat(32);
  process.env.JWT_SECRET = "bb".repeat(32);
  process.env.GOOGLE_CLIENT_ID = "test-client-id";
  process.env.GOOGLE_CLIENT_SECRET = "test-client-secret";
});

vi.mock("../services/google-connection.service.js", async (importOriginal) => {
  const original =
    await importOriginal<
      typeof import("../services/google-connection.service.js")
    >();
  return {
    ...original,
    buildAuthUrl: vi.fn(() => "https://auth.example/consent"),
    verifyState: vi.fn(() => ""),
    exchangeCode: vi.fn(),
    getGoogleStatus: vi.fn(),
    disconnectGoogle: vi.fn(),
    getAccessToken: vi.fn(),
    getAuthedClient: vi.fn(async () => ({})),
    assertGoogleConfigured: vi.fn(),
    createOAuth2Client: vi.fn(),
    signState: vi.fn(),
  };
});

vi.mock("../services/google-drive.service.js", async (importOriginal) => {
  const original =
    await importOriginal<
      typeof import("../services/google-drive.service.js")
    >();
  return {
    ...original,
    exportFileAsDocx: vi.fn(),
    createDocFromDocx: vi.fn(),
  };
});

vi.mock("../services/pdf-generator.service.js", async (importOriginal) => {
  const original =
    await importOriginal<
      typeof import("../services/pdf-generator.service.js")
    >();
  return {
    ...original,
    uploadToCloudinary: vi.fn(
      async (buffer: Buffer) => `data:docx;${buffer.toString("base64")}`,
    ),
  };
});

// Deterministic parser output for the Doc -> profile path.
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
      experience: [],
      projects: [],
      education: [],
      certifications: [],
      links: {},
    }),
  },
}));

import {
  connectGoogle,
  disconnect,
  exportToGoogle,
  googleCallback,
  googleStatus,
  importFromGoogle,
  pickerToken,
} from "../controllers/google.controller.js";
import * as connectionService from "../services/google-connection.service.js";
import * as driveService from "../services/google-drive.service.js";
import { GoogleDriveError } from "../services/google-drive.service.js";

process.env.NODE_ENV = "test";

const DOCUMENT_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>
<w:p><w:pPr><w:pStyle w:val="Title"/></w:pPr><w:r><w:t>Alex Doe</w:t></w:r></w:p>
<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Summary</w:t></w:r></w:p>
<w:p><w:r><w:t>React engineer with dashboard experience</w:t></w:r></w:p>
<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Experience</w:t></w:r></w:p>
<w:p><w:r><w:t>Built React dashboards at Acme</w:t></w:r></w:p>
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

function makeApp(userId: string) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.user = { userId, email: "t@t.co" };
    next();
  });
  app.get("/google/connect", connectGoogle);
  app.get("/google/callback", googleCallback);
  app.get("/google/status", googleStatus);
  app.post("/google/disconnect", disconnect);
  app.get("/google/picker-token", pickerToken);
  app.post("/google/import", importFromGoogle);
  app.post("/google/export/:id", exportToGoogle);
  return app;
}

async function makeUser(key: string): Promise<string> {
  const u = await User.create({
    email: `gctrl-${key}@test.co`,
    passwordHash: bcrypt.hashSync("password123", 10),
    firstName: "G",
    lastName: key,
    emailVerified: true,
  });
  return String(u._id);
}

const mocked = {
  buildAuthUrl: vi.mocked(connectionService.buildAuthUrl),
  verifyState: vi.mocked(connectionService.verifyState),
  exchangeCode: vi.mocked(connectionService.exchangeCode),
  getGoogleStatus: vi.mocked(connectionService.getGoogleStatus),
  disconnectGoogle: vi.mocked(connectionService.disconnectGoogle),
  getAccessToken: vi.mocked(connectionService.getAccessToken),
  getAuthedClient: vi.mocked(connectionService.getAuthedClient),
  exportFileAsDocx: vi.mocked(driveService.exportFileAsDocx),
  createDocFromDocx: vi.mocked(driveService.createDocFromDocx),
};

describe("google controller (#23)", () => {
  let userA = "";
  let userB = "";
  let fixtureDocx: Buffer;

  beforeAll(async () => {
    await connectTestDb();
    userA = await makeUser("a");
    userB = await makeUser("b");
    fixtureDocx = await buildFixtureDocx();
  });

  afterAll(async () => {
    await disconnectTestDb();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    mocked.verifyState.mockReturnValue(userA);
    mocked.exchangeCode.mockResolvedValue({
      configured: true,
      connected: true,
      status: "connected",
      scopes: ["https://www.googleapis.com/auth/drive.file"],
      connectedAt: new Date(),
    });
    mocked.getGoogleStatus.mockResolvedValue({
      configured: true,
      connected: true,
      status: "connected",
      scopes: ["https://www.googleapis.com/auth/drive.file"],
      connectedAt: new Date(),
    });
    mocked.disconnectGoogle.mockResolvedValue(undefined);
    mocked.getAccessToken.mockResolvedValue("at-picker-token");
    mocked.getAuthedClient.mockResolvedValue({} as never);
    mocked.exportFileAsDocx.mockResolvedValue(fixtureDocx);
    mocked.createDocFromDocx.mockResolvedValue({
      id: "gdoc-99",
      webViewLink: "https://docs.google.com/document/d/gdoc-99/edit",
      name: "v1",
    });
  });

  it("connect returns the Google consent URL as JSON for client navigation", async () => {
    const res = await request(makeApp(userA)).get("/google/connect");
    expect(res.status).toBe(200);
    expect(res.body.data.url).toBe("https://auth.example/consent");
  });

  it("callback exchanges the code for the state-bound user and redirects to Settings as connected", async () => {
    mocked.verifyState.mockReturnValue(userA);
    const res = await request(makeApp(userA)).get(
      "/google/callback?code=abc&state=signed-state",
    );
    expect(res.status).toBe(302);
    expect(res.headers.location).toContain("/settings?google=connected");
    expect(mocked.exchangeCode).toHaveBeenCalledWith(
      userA,
      "abc",
      "signed-state",
    );
  });

  it("callback with a bad state redirects to Settings as error and never exchanges", async () => {
    mocked.verifyState.mockImplementation(() => {
      throw new connectionService.InvalidGoogleStateError();
    });
    const res = await request(makeApp(userA)).get(
      "/google/callback?code=abc&state=tampered",
    );
    expect(res.status).toBe(302);
    expect(res.headers.location).toContain("/settings?google=error");
    expect(mocked.exchangeCode).not.toHaveBeenCalled();
  });

  it("status reports the connection summary without any token", async () => {
    const res = await request(makeApp(userA)).get("/google/status");
    expect(res.status).toBe(200);
    expect(res.body.data.connected).toBe(true);
    expect(JSON.stringify(res.body)).not.toContain("rt-");
    expect(JSON.stringify(res.body)).not.toContain("accessToken");
  });

  it("disconnect revokes and returns the disconnected status", async () => {
    mocked.getGoogleStatus.mockResolvedValue({
      configured: true,
      connected: false,
      status: "disconnected",
      scopes: [],
      connectedAt: null,
    });
    const res = await request(makeApp(userA)).post("/google/disconnect");
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe("disconnected");
    expect(mocked.disconnectGoogle).toHaveBeenCalledWith(userA);
  });

  it("picker-token returns a minted access token; disconnected maps to 409", async () => {
    const ok = await request(makeApp(userA)).get("/google/picker-token");
    expect(ok.status).toBe(200);
    expect(ok.body.data.accessToken).toBe("at-picker-token");

    mocked.getAccessToken.mockRejectedValue(
      new connectionService.GoogleDisconnectedError(),
    );
    const gone = await request(makeApp(userA)).get("/google/picker-token");
    expect(gone.status).toBe(409);
    expect(gone.body.error.code).toBe("GOOGLE_DISCONNECTED");
  });

  it("AUD-33 picker guard: disconnected status answers 409 and never mints a token", async () => {
    mocked.getGoogleStatus.mockResolvedValue({
      configured: true,
      connected: false,
      status: "disconnected",
      scopes: [],
      connectedAt: null,
    });
    const res = await request(makeApp(userA)).get("/google/picker-token");
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("GOOGLE_DISCONNECTED");
    expect(mocked.getAccessToken).not.toHaveBeenCalled();
  });

  it("AUD-33 picker guard: connected without drive.file scope answers 409 and never mints", async () => {
    mocked.getGoogleStatus.mockResolvedValue({
      configured: true,
      connected: true,
      status: "connected",
      scopes: ["https://www.googleapis.com/auth/gmail.send"],
      connectedAt: new Date(),
    });
    const res = await request(makeApp(userA)).get("/google/picker-token");
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("GOOGLE_DISCONNECTED");
    expect(mocked.getAccessToken).not.toHaveBeenCalled();
  });

  it("import populates the profile via the parse path and stores a DOCX master", async () => {
    const res = await request(makeApp(userA))
      .post("/google/import")
      .send({ fileId: "picked-file-1" });
    expect(res.status).toBe(201);
    expect(mocked.exportFileAsDocx).toHaveBeenCalledWith(
      expect.anything(),
      "picked-file-1",
    );
    // Import is read-only on the picked file: no Doc creation either.
    expect(mocked.createDocFromDocx).not.toHaveBeenCalled();

    const profile = await Profile.findOne({ userId: userA }).lean().exec();
    expect(profile?.summary).toBe("React engineer.");

    const master = await Resume.findOne({
      userId: userA,
      isProfileResume: true,
    })
      .sort({ createdAt: -1 })
      .lean()
      .exec();
    expect(master?.sourceFormat).toBe("docx");
    expect(master?.versionLabel).toContain("google_import");
    expect(master?.docxUrl).toContain("data:");
  });

  it("import surfaces drive errors (e.g. Picker guidance) as 400 GOOGLE_DRIVE_ERROR", async () => {
    mocked.exportFileAsDocx.mockRejectedValue(
      new GoogleDriveError(
        "Google Drive denied access to that file. Pick it with the Google Picker so the app is granted access.",
      ),
    );
    const res = await request(makeApp(userA))
      .post("/google/import")
      .send({ fileId: "nope" });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("GOOGLE_DRIVE_ERROR");
    expect(res.body.error.message).toContain("Picker");
  });

  it("import rejects a non-DOCX export as GOOGLE_INVALID_DOCX", async () => {
    mocked.exportFileAsDocx.mockResolvedValue(Buffer.from("not a zip"));
    const res = await request(makeApp(userA))
      .post("/google/import")
      .send({ fileId: "bad" });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("GOOGLE_INVALID_DOCX");
  });

  async function seedMaster(userId: string) {
    const dataUrl =
      "data:application/vnd.openxmlformats-officedocument.wordprocessingml.document;base64," +
      fixtureDocx.toString("base64");
    return Resume.create({
      userId,
      isProfileResume: true,
      version: 1,
      versionLabel: "master_v1",
      docxUrl: dataUrl,
      sourceFormat: "docx",
      status: "draft",
      tailoredSummary: "",
      skills: [],
      experience: [],
      projects: [],
      sectionOrder: ["skills", "experience", "projects", "education"],
      atsScore: zeroAtsScore,
    });
  }

  it("export renders DOCX bytes, creates a new Doc, and stores the link on the Resume version", async () => {
    await seedMaster(userA);
    const target = await Resume.create({
      userId: userA,
      version: 2,
      versionLabel: "Tailored_v2",
      tailoredSummary: "Tai summary",
      skills: [
        {
          name: "React",
          category: "frontend",
          yearsOfExperience: 3,
          proficiency: "advanced",
          isHighlighted: true,
        },
      ],
      experience: [],
      projects: [],
      sectionOrder: ["skills", "experience", "projects", "education"],
      atsScore: zeroAtsScore,
      status: "generated",
    });

    const res = await request(makeApp(userA)).post(
      `/google/export/${target._id}`,
    );
    expect(res.status).toBe(200);
    expect(res.body.data.googleDocId).toBe("gdoc-99");
    expect(res.body.data.googleDocUrl).toContain("gdoc-99");

    const call = mocked.createDocFromDocx.mock.calls[0];
    expect(Buffer.isBuffer(call[1])).toBe(true);
    expect(call[2]).toBe("Tailored_v2");

    const saved = await Resume.findById(target._id).lean().exec();
    expect(saved?.googleDocId).toBe("gdoc-99");
    expect(saved?.googleDocUrl).toContain("gdoc-99");
    expect(saved?.googleExportedAt).toBeTruthy();
  });

  it("export without a DOCX master returns 400 NO_DOCX_MASTER", async () => {
    const target = await Resume.create({
      userId: userB,
      version: 1,
      versionLabel: "pdf_only_v1",
      tailoredSummary: "",
      skills: [],
      experience: [],
      projects: [],
      sectionOrder: [],
      atsScore: zeroAtsScore,
      status: "generated",
    });
    const res = await request(makeApp(userB)).post(
      `/google/export/${target._id}`,
    );
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("NO_DOCX_MASTER");
    expect(mocked.createDocFromDocx).not.toHaveBeenCalled();
  });

  it("export of another user's resume is 404 and creates nothing", async () => {
    const foreign = await Resume.create({
      userId: userB,
      version: 5,
      versionLabel: "foreign_v5",
      tailoredSummary: "",
      skills: [],
      experience: [],
      projects: [],
      sectionOrder: [],
      atsScore: zeroAtsScore,
      status: "generated",
    });
    const res = await request(makeApp(userA)).post(
      `/google/export/${foreign._id}`,
    );
    expect(res.status).toBe(404);
    expect(mocked.createDocFromDocx).not.toHaveBeenCalled();
  });
});
