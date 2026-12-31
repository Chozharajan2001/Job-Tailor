import {
  describe,
  it,
  expect,
  beforeAll,
  afterAll,
  beforeEach,
  vi,
} from "vitest";
import bcrypt from "bcryptjs";
import { connectTestDb, disconnectTestDb } from "./helpers/test-db.js";
import { User } from "../models/User.model.js";
import { GoogleConnection } from "../models/GoogleConnection.model.js";
import { encryptRefreshToken } from "../services/google-crypto.service.js";
import { GMAIL_SCOPES } from "../services/google-connection.service.js";

vi.hoisted(() => {
  process.env.GOOGLE_TOKEN_ENCRYPTION_KEY = "aa".repeat(32);
  process.env.JWT_SECRET = "bb".repeat(32);
  process.env.GOOGLE_CLIENT_ID = "test-client-id";
  process.env.GOOGLE_CLIENT_SECRET = "test-client-secret";
});

const fakeGmail = vi.hoisted(() => ({
  sentRaw: [] as string[],
  draftRaw: [] as string[],
  threadMessages: [] as Array<Record<string, unknown>>,
}));

vi.mock("googleapis", () => {
  class FakeOAuth2 {
    credentials: Record<string, string> = {};
    constructor(..._args: unknown[]) {}
    generateAuthUrl(opts: {
      scope: string[];
      state: string;
      include_granted_scopes: boolean;
    }) {
      return `https://auth.example/?scope=${encodeURIComponent(opts.scope.join(" "))}&include=${opts.include_granted_scopes}&state=${opts.state}`;
    }
    setCredentials(creds: Record<string, string>) {
      this.credentials = { ...this.creds, ...creds };
    }
    async getAccessToken() {
      return { token: "at-fresh" };
    }
    async getToken() {
      return { tokens: { refresh_token: "rt", scope: "x" } };
    }
    async revokeToken() {
      return {};
    }
  }
  const gmailClient = {
    users: {
      messages: {
        send: async (params: { requestBody: { raw: string } }) => {
          fakeGmail.sentRaw.push(params.requestBody.raw);
          return { data: { id: "gm-1", threadId: "gt-1" } };
        },
      },
      drafts: {
        create: async (params: {
          requestBody: { message: { raw: string } };
        }) => {
          fakeGmail.draftRaw.push(params.requestBody.message.raw);
          return {
            data: { id: "gd-1", message: { id: "gm-2", threadId: "gt-1" } },
          };
        },
        send: async () => ({ data: { id: "gm-3", threadId: "gt-1" } }),
      },
      threads: {
        get: async () => ({ data: { messages: fakeGmail.threadMessages } }),
      },
    },
  };
  return {
    google: {
      auth: { OAuth2: FakeOAuth2 },
      drive: () => ({}),
      gmail: () => gmailClient,
    },
  };
});

vi.mock("../services/ai-provider/provider-manager.js", () => ({
  aiProviderManager: {
    generateStructuredOutput: vi.fn(async () => {
      throw new Error("provider down");
    }),
  },
}));

import {
  assertGmailConnected,
  buildRawMessage,
  buildTrackedHtml,
  classifyReply,
  classifyReplyFallback,
  signReferralClickTarget,
  createOutreachDraft,
  fetchInboundThreadMessages,
  GmailNotConnectedError,
  sendOutreachMessage,
} from "../services/gmail-outreach.service.js";
import { buildAuthUrl } from "../services/google-connection.service.js";
import type { IProfile } from "../models/Profile.model.js";

process.env.NODE_ENV = "test";

async function makeUser(key: string): Promise<string> {
  const u = await User.create({
    email: `gm-${key}@test.co`,
    passwordHash: bcrypt.hashSync("password123", 10),
    firstName: "G",
    lastName: key,
    emailVerified: true,
  });
  return String(u._id);
}

const profileStub = {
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
} as unknown as IProfile;

describe("gmail outreach transport (#15)", () => {
  let driveOnlyUser = "";
  let gmailUser = "";

  beforeAll(async () => {
    await connectTestDb();
    driveOnlyUser = await makeUser("drive");
    gmailUser = await makeUser("gmail");
    await GoogleConnection.create({
      userId: driveOnlyUser,
      provider: "google",
      encryptedRefreshToken: encryptRefreshToken("rt-drive"),
      scopes: ["https://www.googleapis.com/auth/drive.file"],
      status: "connected",
    });
    await GoogleConnection.create({
      userId: gmailUser,
      provider: "google",
      encryptedRefreshToken: encryptRefreshToken("rt-gmail"),
      scopes: ["https://www.googleapis.com/auth/drive.file", ...GMAIL_SCOPES],
      status: "connected",
    });
  });

  afterAll(async () => {
    await disconnectTestDb();
  });

  beforeEach(() => {
    fakeGmail.sentRaw = [];
    fakeGmail.draftRaw = [];
    fakeGmail.threadMessages = [];
  });

  it("buildAuthUrl(gmail) requests gmail scopes incrementally", () => {
    const url = buildAuthUrl(gmailUser, "gmail");
    expect(url).toContain(encodeURIComponent(GMAIL_SCOPES[0]));
    expect(url).toContain("include=true");
    const driveUrl = buildAuthUrl(gmailUser);
    expect(driveUrl).not.toContain("gmail");
  });

  it("scope gate: drive-only connection cannot use Gmail features", async () => {
    await expect(assertGmailConnected(driveOnlyUser)).rejects.toThrow(
      GmailNotConnectedError,
    );
    await expect(
      sendOutreachMessage(driveOnlyUser, {
        to: "a@b.co",
        subject: "Hi",
        text: "body",
      }),
    ).rejects.toThrow(GmailNotConnectedError);
    await expect(assertGmailConnected(gmailUser)).resolves.toBeUndefined();
  });

  it("buildRawMessage: plain, multipart+attachment, and header sanitization", () => {
    const plain = buildRawMessage({
      to: "priya@acme.com",
      subject: "Hello\nInjected: yes",
      text: "Hi Priya",
    });
    expect(plain).toContain("To: priya@acme.com");
    expect(
      plain.split("\n").filter((l) => l.startsWith("Subject:")),
    ).toHaveLength(1);
    expect(plain).not.toContain("Injected: yes\n");
    expect(plain).toContain("Hi Priya");

    const pdfBytes = Buffer.from("fake-pdf-content");
    const multi = buildRawMessage({
      to: "priya@acme.com",
      subject: "Role",
      text: "See attached",
      html: "<p>See attached</p>",
      attachment: {
        filename: "resume.pdf",
        content: pdfBytes,
        contentType: "application/pdf",
      },
    });
    expect(multi).toContain("multipart/mixed");
    expect(multi).toContain(pdfBytes.toString("base64"));
    expect(multi).toContain('filename="resume.pdf"');
  });

  it("buildTrackedHtml wraps links and appends the open pixel, escaping HTML", () => {
    const html = buildTrackedHtml(
      "Hi <script>alert(1)</script>\nSee https://example.com/role?id=1 now",
      "tok123",
      "https://api.example.com",
    );
    expect(html).not.toContain("<script>alert");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain(
      `href="https://api.example.com/api/v1/referral-track/click/tok123?url=https%3A%2F%2Fexample.com%2Frole%3Fid%3D1&sig=${signReferralClickTarget(
        "tok123",
        "https://example.com/role?id=1",
      )}"`,
    );
    expect(html).toContain(
      '<img src="https://api.example.com/api/v1/referral-track/open/tok123"',
    );
  });

  it("send + draft round-trip through the fake Gmail client", async () => {
    const sent = await sendOutreachMessage(gmailUser, {
      to: "priya@acme.com",
      subject: "Referral request",
      text: "Body text",
    });
    expect(sent.messageId).toBe("gm-1");
    const decoded = Buffer.from(fakeGmail.sentRaw[0], "base64url").toString(
      "utf8",
    );
    expect(decoded).toContain("Subject: Referral request");
    expect(decoded).toContain("Body text");

    const draft = await createOutreachDraft(gmailUser, {
      to: "priya@acme.com",
      subject: "Draft subj",
      text: "Draft body",
    });
    expect(draft.draftId).toBe("gd-1");
  });

  it("fetchInboundThreadMessages keeps only INBOX mail and decodes bodies", async () => {
    const enc = (s: string) => Buffer.from(s, "utf8").toString("base64url");
    fakeGmail.threadMessages = [
      {
        id: "sent-1",
        labelIds: ["SENT"],
        payload: { headers: [], body: { data: enc("my pitch") } },
      },
      {
        id: "in-1",
        labelIds: ["INBOX"],
        payload: {
          headers: [
            { name: "From", value: "Priya <priya@acme.com>" },
            { name: "Subject", value: "Re: referral" },
          ],
          mimeType: "text/plain",
          body: { data: enc("Thanks! Happy to refer you.") },
        },
      },
    ];
    const inbound = await fetchInboundThreadMessages(gmailUser, "gt-1");
    expect(inbound).toHaveLength(1);
    expect(inbound[0].gmailMessageId).toBe("in-1");
    expect(inbound[0].body).toBe("Thanks! Happy to refer you.");
    expect(inbound[0].from).toContain("priya@acme.com");
  });

  it("reply classification fallback: positive / negative / question", () => {
    expect(classifyReplyFallback("Thanks! Happy to make an intro.")).toBe(
      "positive",
    );
    expect(classifyReplyFallback("Sorry, we are not hiring right now.")).toBe(
      "negative",
    );
    expect(
      classifyReplyFallback("Could you share your current salary range?"),
    ).toBe("question");
  });

  it("classifyReply falls back to keywords + profile-grounded draft answer on provider failure", async () => {
    const result = await classifyReply(
      "Thanks for reaching out - could you share your portfolio?",
      {
        contactFirstName: "Priya",
        companyName: "Acme Corp",
        jobTitle: "Frontend Engineer",
      },
      profileStub,
    );
    expect(result.classification).toBe("question");
    expect(result.answerBody).toContain("Priya");
    expect(result.answerBody).toContain("React");
  });
});
