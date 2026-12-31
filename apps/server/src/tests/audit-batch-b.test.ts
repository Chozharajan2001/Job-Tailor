/**
 * AUD-06 / AUD-10 / AUD-29 regression tests (audit 2026-12-31, Batch B).
 *
 * - AUD-06: resend-verification rotated the stored token hash but no
 *   mail was ever sent; the service must return the plaintext token
 *   (+ expiry) and the controller handlers must email it via
 *   sendVerificationEmail, keeping silent-success semantics.
 * - AUD-10: LinkedIn CSV import compacted the header map with
 *   filter(Boolean), shifting columns after any unmapped header.
 * - AUD-29: profile PDF upload deleted its temp file only on the
 *   success path and never destroyed the pdf.js parser.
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
import { Request, Response } from "express";
import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
import bcrypt from "bcryptjs";
import { connectTestDb, disconnectTestDb } from "./helpers/test-db.js";
import { User } from "../models/User.model.js";
import { Profile } from "../models/Profile.model.js";
import { config } from "../config/index.js";

const pdfControl = vi.hoisted(() => ({
  text: "Extracted resume text",
  getTextError: null as Error | null,
  destroyError: null as Error | null,
  destroyCalls: 0,
}));

vi.mock("../services/email.service.js", () => ({
  sendVerificationEmail: vi.fn(async () => {}),
  sendPasswordResetEmail: vi.fn(async () => {}),
}));

vi.mock("pdf-parse", () => ({
  PDFParse: class {
    constructor(_opts: { data: Buffer }) {}
    async getText(): Promise<{ text: string }> {
      if (pdfControl.getTextError) throw pdfControl.getTextError;
      return { text: pdfControl.text };
    }
    async destroy(): Promise<void> {
      pdfControl.destroyCalls += 1;
      if (pdfControl.destroyError) throw pdfControl.destroyError;
    }
  },
}));

vi.mock("../services/resume-parser.service.js", () => ({
  parseResumeText: vi.fn(),
}));

import {
  registerUser,
  resendVerificationEmail,
  verifyEmail,
} from "../services/auth.service.js";
import {
  resendVerification,
  resendVerificationHandler,
} from "../controllers/auth.controller.js";
import { sendVerificationEmail } from "../services/email.service.js";
import { parseLinkedInConnectionsCsv } from "../services/referral-contacts.service.js";
import { uploadAndPopulateProfile } from "../services/profile.service.js";
import { parseResumeText } from "../services/resume-parser.service.js";

process.env.NODE_ENV = "test";

const mockSendVerification = vi.mocked(sendVerificationEmail);
const mockParseResumeText = vi.mocked(parseResumeText);
const PASSWORD = "Passw0rd!2026";

function sha256(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function mockRes() {
  return {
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
}

async function callHandler(
  handler: (req: Request, res: Response) => Promise<void>,
  body: Record<string, unknown>,
) {
  const res = mockRes();
  await handler({ body } as unknown as Request, res as unknown as Response);
  return res;
}

function genericResendBody(res: ReturnType<typeof mockRes>): string {
  return (res.body as { data?: { message?: string } }).data?.message ?? "";
}
beforeAll(async () => {
  await connectTestDb();
});
afterAll(async () => {
  await disconnectTestDb();
});
beforeEach(async () => {
  await User.deleteMany({});
  await Profile.deleteMany({});
  vi.clearAllMocks();
  mockSendVerification.mockResolvedValue(undefined);
  pdfControl.text = "Extracted resume text";
  pdfControl.getTextError = null;
  pdfControl.destroyError = null;
  pdfControl.destroyCalls = 0;
});

describe("AUD-06 resend-verification actually sends the email", () => {
  it("service returns plaintext token + expiry and stores only its hash; emailed token verifies", async () => {
    const registered = await registerUser({
      email: "Resend@Test.dev",
      password: PASSWORD,
      firstName: "Re",
      lastName: "Sender",
    });

    const result = await resendVerificationEmail("resend@test.dev");

    expect(result).not.toBeNull();
    expect(result!.email).toBe("resend@test.dev");
    expect(result!.verificationToken).toBeTruthy();
    expect(result!.verificationToken).not.toBe(registered.verificationToken);
    expect(result!.verificationExpires.getTime()).toBeGreaterThan(Date.now());

    const stored = await User.findOne({ email: "resend@test.dev" }).lean();
    expect(stored!.emailVerificationToken).toBe(
      sha256(result!.verificationToken),
    );
    expect(stored!.emailVerificationExpires!.getTime()).toBe(
      result!.verificationExpires.getTime(),
    );

    // The token handed back for emailing is the live one (old one rotated out).
    await expect(verifyEmail(registered.verificationToken)).rejects.toThrow();
    await verifyEmail(result!.verificationToken);
    const verified = await User.findOne({ email: "resend@test.dev" }).lean();
    expect(verified!.emailVerified).toBe(true);
  });
  it("service silently returns null for unknown and already-verified emails", async () => {
    await expect(
      resendVerificationEmail("nobody@test.dev"),
    ).resolves.toBeNull();

    await registerUser({
      email: "done@test.dev",
      password: PASSWORD,
      firstName: "Done",
      lastName: "Already",
    });
    const first = await resendVerificationEmail("done@test.dev");
    await verifyEmail(first!.verificationToken);

    await expect(resendVerificationEmail("done@test.dev")).resolves.toBeNull();
    const stored = await User.findOne({ email: "done@test.dev" }).lean();
    expect(stored!.emailVerified).toBe(true);
    expect(stored!.emailVerificationToken).toBeFalsy();
  });
  it("routed handler emails the rotated link (routed handler)", async () => {
    await registerUser({
      email: "mailme@test.dev",
      password: PASSWORD,
      firstName: "Mail",
      lastName: "Me",
    });

    const res = await callHandler(resendVerificationHandler, {
      email: "mailme@test.dev",
    });

    expect(res.statusCode).toBe(200);
    expect(genericResendBody(res)).toMatch(/verification link/);
    expect(mockSendVerification).toHaveBeenCalledTimes(1);
    const [to, url, expires] = mockSendVerification.mock.calls[0];
    expect(to).toBe("mailme@test.dev");
    expect(expires).toBeInstanceOf(Date);
    const prefix = `${config.email.frontendUrl}/verify-email?token=`;
    expect(String(url).startsWith(prefix)).toBe(true);
    const emailedToken = String(url).slice(prefix.length);
    expect(emailedToken).toBeTruthy();

    // The emailed link is functional, not a stale/dead token.
    await verifyEmail(emailedToken);
    const stored = await User.findOne({ email: "mailme@test.dev" }).lean();
    expect(stored!.emailVerified).toBe(true);
  });
  it("duplicate handler also emails (no second dead path)", async () => {
    await registerUser({
      email: "dup@test.dev",
      password: PASSWORD,
      firstName: "Dup",
      lastName: "Handler",
    });

    const res = await callHandler(resendVerification, {
      email: "dup@test.dev",
    });

    expect(res.statusCode).toBe(200);
    expect(mockSendVerification).toHaveBeenCalledTimes(1);
    expect(mockSendVerification.mock.calls[0][1]).toContain(
      "/verify-email?token=",
    );
  });
  it("handlers keep silent-success for unknown/verified without sending mail", async () => {
    const unknown = await callHandler(resendVerificationHandler, {
      email: "ghost@test.dev",
    });
    expect(unknown.statusCode).toBe(200);
    expect(genericResendBody(unknown)).toMatch(/verification link/);
    expect(mockSendVerification).not.toHaveBeenCalled();

    const registered = await registerUser({
      email: "verified@test.dev",
      password: PASSWORD,
      firstName: "Ver",
      lastName: "Ified",
    });
    await verifyEmail(registered.verificationToken);
    mockSendVerification.mockClear();

    const verified = await callHandler(resendVerificationHandler, {
      email: "verified@test.dev",
    });
    expect(verified.statusCode).toBe(200);
    expect(genericResendBody(verified)).toBe(genericResendBody(unknown));
    expect(mockSendVerification).not.toHaveBeenCalled();
  });
});

describe("AUD-10 LinkedIn CSV import preserves original column indices", () => {
  it("unmapped Notes column before Email does not shift fields", () => {
    const csv = [
      "First Name,Notes,Email Address,Company,Position",
      "Priya,call on Tuesday,priya@acme.com,Acme Corp,Engineering Manager",
    ].join("\n");

    const parsed = parseLinkedInConnectionsCsv(csv);

    expect(parsed).toHaveLength(1);
    expect(parsed[0]).toEqual({
      firstName: "Priya",
      email: "priya@acme.com",
      company: "Acme Corp",
      title: "Engineering Manager",
    });
  });
  it("unmapped leading and quoted-comma columns keep later fields aligned", () => {
    const csv = [
      "Connected On,First Name,Notes,Last Name,Email Address",
      '01 Jan 2024,Priya,"met at conf, follow up",Sharma,priya@acme.com',
    ].join("\n");

    const parsed = parseLinkedInConnectionsCsv(csv);

    expect(parsed).toHaveLength(1);
    expect(parsed[0].firstName).toBe("Priya");
    expect(parsed[0].lastName).toBe("Sharma");
    expect(parsed[0].email).toBe("priya@acme.com");
  });
  it("trailing unmapped column (Connected On) still maps all fields", () => {
    const csv = [
      "First Name,Last Name,URL,Email Address,Company,Position,Connected On",
      "Priya,Sharma,https://linkedin.com/in/priya,priya@acme.com,Acme,Manager,01 Jan 2024",
    ].join("\n");

    const parsed = parseLinkedInConnectionsCsv(csv);

    expect(parsed).toHaveLength(1);
    expect(parsed[0].linkedinUrl).toBe("https://linkedin.com/in/priya");
    expect(parsed[0].email).toBe("priya@acme.com");
    expect(parsed[0].company).toBe("Acme");
    expect(parsed[0].title).toBe("Manager");
  });
});

describe("AUD-29 profile PDF upload cleans up temp file + parser on every path", () => {
  function makeTempUpload(): { file: Express.Multer.File; filePath: string } {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "jt-audit29-"));
    const filePath = path.join(dir, "resume.pdf");
    fs.writeFileSync(filePath, Buffer.from("%PDF-fake-bytes"));
    return {
      file: { path: filePath } as unknown as Express.Multer.File,
      filePath,
    };
  }

  const parsedProfile = {
    summary: "Seasoned engineer",
    skills: [],
    experience: [],
    projects: [],
    education: [],
    certifications: [],
    links: {},
  } satisfies Awaited<ReturnType<typeof parseResumeText>>;

  async function makeUserId(): Promise<string> {
    const user = await User.create({
      email: "uploader@test.dev",
      passwordHash: bcrypt.hashSync(PASSWORD, 10),
      firstName: "Up",
      lastName: "Loader",
    });
    return String(user._id);
  }
  it("empty extracted text: temp file deleted, parser destroyed, PDF_EMPTY thrown", async () => {
    const userId = await makeUserId();
    const { file, filePath } = makeTempUpload();
    pdfControl.text = "   \n  ";

    await expect(uploadAndPopulateProfile(userId, file)).rejects.toMatchObject({
      code: "PDF_EMPTY",
    });
    expect(mockParseResumeText).not.toHaveBeenCalled();
    expect(fs.existsSync(filePath)).toBe(false);
    expect(pdfControl.destroyCalls).toBe(1);
  });
  it("extraction failure: temp file deleted, parser destroyed", async () => {
    const userId = await makeUserId();
    const { file, filePath } = makeTempUpload();
    pdfControl.getTextError = new Error("corrupt pdf");

    await expect(uploadAndPopulateProfile(userId, file)).rejects.toThrow(
      "corrupt pdf",
    );
    expect(fs.existsSync(filePath)).toBe(false);
    expect(pdfControl.destroyCalls).toBe(1);
  });
  it("AI parse failure: temp file deleted, parser destroyed", async () => {
    const userId = await makeUserId();
    const { file, filePath } = makeTempUpload();
    mockParseResumeText.mockRejectedValue(new Error("provider down"));

    await expect(uploadAndPopulateProfile(userId, file)).rejects.toThrow(
      "provider down",
    );
    expect(mockParseResumeText).toHaveBeenCalledWith(pdfControl.text);
    expect(fs.existsSync(filePath)).toBe(false);
    expect(pdfControl.destroyCalls).toBe(1);
  });
  it("success: profile populated, temp file deleted, parser destroyed exactly once", async () => {
    const userId = await makeUserId();
    const { file, filePath } = makeTempUpload();
    mockParseResumeText.mockResolvedValue(parsedProfile);

    const profile = await uploadAndPopulateProfile(userId, file);

    expect(profile.summary).toBe("Seasoned engineer");
    expect(fs.existsSync(filePath)).toBe(false);
    expect(pdfControl.destroyCalls).toBe(1);
  });
  it("parser destroy failure never masks success or skips unlink", async () => {
    const userId = await makeUserId();
    const { file, filePath } = makeTempUpload();
    mockParseResumeText.mockResolvedValue(parsedProfile);
    pdfControl.destroyError = new Error("destroy blew up");

    const profile = await uploadAndPopulateProfile(userId, file);

    expect(profile.summary).toBe("Seasoned engineer");
    expect(fs.existsSync(filePath)).toBe(false);
    expect(pdfControl.destroyCalls).toBe(1);
  });
});
