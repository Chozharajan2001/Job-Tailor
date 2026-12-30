/**
 * Email Digest Workflow Integration Tests (#6) - direct service/controller
 * calls against an in-memory DB. FeedService and the mail sender are
 * mocked at their module boundaries; selection/dedup/token logic is real.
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
import { User } from "../models/User.model.js";
import { connectTestDb, disconnectTestDb } from "./helpers/test-db.js";

vi.mock("../services/feed.service.js", () => ({
  FeedService: { getPersonalizedFeed: vi.fn() },
}));
vi.mock("../services/email.service.js", () => ({
  isEmailConfigured: () => true,
  sendEmailDigestHtml: vi.fn(),
}));

import { FeedService } from "../services/feed.service.js";
import { sendEmailDigestHtml } from "../services/email.service.js";
import {
  createUnsubscribeToken,
  runEmailDigest,
} from "../services/email-digest.service.js";
import {
  updateEmailDigestPreferences,
  unsubscribeEmailDigest,
} from "../controllers/email-digest.controller.js";

process.env.NODE_ENV = "test";

const mockFeed = vi.mocked(FeedService.getPersonalizedFeed);
const mockSend = vi.mocked(sendEmailDigestHtml);

const NOW = new Date("2026-12-30T09:00:00.000Z");
let testUserId: mongoose.Types.ObjectId;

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

const J1_ID = new mongoose.Types.ObjectId().toString();
const J2_ID = new mongoose.Types.ObjectId().toString();
const J3_ID = new mongoose.Types.ObjectId().toString();
const J4_ID = new mongoose.Types.ObjectId().toString();
const feedJobs = [
  { _id: J1_ID, jobTitle: "Normal Role", companyName: "Acme", ghostRisk: 0.1 },
  { _id: J2_ID, jobTitle: "Ghosty Role", companyName: "Acme", ghostRisk: 0.9 },
  {
    _id: J3_ID,
    jobTitle: "Cleared Role",
    companyName: "Acme",
    ghostRisk: 0.95,
    userGhostVerdict: "real",
  },
  {
    _id: J4_ID,
    jobTitle: "Already Sent Role",
    companyName: "Acme",
    ghostRisk: 0,
  },
];

beforeAll(async () => {
  await connectTestDb();
  const user = await User.create({
    email: "digest@example.com",
    passwordHash:
      "$2b$10$abcdefghijklmnopqrstuuABCDEFGHIJKLMNOPQRSTUVWXYZ012345",
    firstName: "Dig",
    lastName: "Est",
    emailDigest: { enabled: true, frequency: "daily" },
    digestHistory: [{ jobId: J4_ID, sentAt: new Date() }],
  });
  testUserId = user._id as mongoose.Types.ObjectId;
});

afterAll(async () => {
  await User.deleteMany({ _id: testUserId });
  await disconnectTestDb();
});

beforeEach(() => {
  mockFeed.mockReset();
  mockSend.mockReset();
  mockSend.mockResolvedValue(true);
  mockFeed.mockResolvedValue({
    feed: feedJobs,
    pagination: { total: 4, page: 1, pages: 1, limit: 25 },
  } as never);
});

describe("email digest workflow (#6)", () => {
  it("sends once with ghost/history filtering, then records lastSent + history", async () => {
    const summary = await runEmailDigest({ now: NOW, frequency: "daily" });
    expect(summary.sent).toBe(1);
    expect(summary.jobsSent).toBe(2); // j1 + j3 (j2 ghost-skipped, j4 already sent)
    expect(mockSend).toHaveBeenCalledTimes(1);
    const html = mockSend.mock.calls[0][2] as unknown as string;
    expect(html).toContain("Normal Role");
    expect(html).toContain("Cleared Role");
    expect(html).not.toContain("Ghosty Role");

    const stored = await User.findById(testUserId).lean().exec();
    expect(new Date(stored!.emailDigest.lastSent!).getTime()).toBe(
      NOW.getTime(),
    );
    expect(stored!.digestHistory).toHaveLength(3); // seeded j4 + j1 + j3
  });

  it("does not resend on an immediate second run (not due)", async () => {
    const summary = await runEmailDigest({ now: NOW, frequency: "daily" });
    expect(summary.sent).toBe(0);
    expect(mockSend).not.toHaveBeenCalled();
  });

  it("sends nothing in the next window when everything was already sent", async () => {
    const later = new Date(NOW.getTime() + 2 * 24 * 60 * 60 * 1000);
    const summary = await runEmailDigest({ now: later, frequency: "daily" });
    expect(summary.sent).toBe(0);
    expect(mockSend).not.toHaveBeenCalled();
  });

  it("updates preferences via the controller", async () => {
    const res = mockRes();
    await updateEmailDigestPreferences(
      {
        user: { userId: testUserId.toString() },
        body: { enabled: true, frequency: "weekly" },
      } as never,
      res as never,
    );
    expect(res.statusCode).toBe(200);
    const stored = await User.findById(testUserId).lean().exec();
    expect(stored!.emailDigest.frequency).toBe("weekly");
    expect(stored!.emailDigest.enabled).toBe(true);
  });

  it("unsubscribes with a valid token and rejects a tampered one", async () => {
    const badRes = mockRes();
    await unsubscribeEmailDigest(
      { query: { token: "tampered.token" } } as never,
      badRes as never,
    );
    expect(badRes.statusCode).toBe(400);

    const token = createUnsubscribeToken(testUserId.toString(), NOW);
    const res = mockRes();
    await unsubscribeEmailDigest({ query: { token } } as never, res as never);
    expect(res.statusCode).toBe(200);
    const stored = await User.findById(testUserId).lean().exec();
    expect(stored!.emailDigest.enabled).toBe(false);
  });
});
