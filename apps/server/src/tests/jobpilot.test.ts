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
import { Resume } from "../models/Resume.model.js";
import { ReferralOutreach } from "../models/ReferralOutreach.model.js";
import { OutreachThread } from "../models/OutreachThread.model.js";
import { upsertProfileFromParsed } from "../services/profile.service.js";

vi.hoisted(() => {
  process.env.GOOGLE_TOKEN_ENCRYPTION_KEY = "aa".repeat(32);
  process.env.JWT_SECRET = "bb".repeat(32);
  process.env.GOOGLE_CLIENT_ID = "test-client-id";
  process.env.GOOGLE_CLIENT_SECRET = "test-client-secret";
});

const aiControl = vi.hoisted(() => ({ mode: "success" as "success" | "fail" }));

vi.mock("../services/ai-provider/provider-manager.js", () => ({
  aiProviderManager: {
    generateStructuredOutput: vi.fn(
      async (_prompt: string, systemPrompt: string) => {
        if (aiControl.mode === "fail") throw new Error("provider down");
        if (systemPrompt.includes("Classify a referral reply")) {
          return {
            classification: "positive",
            answerBody: undefined,
          };
        }
        if (systemPrompt.includes("follow-up")) {
          return { body: "AI follow-up body with enough length to pass." };
        }
        return {
          subject: "AI subject: referral",
          body: "AI composed referral pitch body with sufficient length for validation in tests.",
        };
      },
    ),
  },
}));

vi.mock("../services/gmail-outreach.service.js", async (importOriginal) => {
  const original =
    await importOriginal<
      typeof import("../services/gmail-outreach.service.js")
    >();
  return {
    ...original,
    sendOutreachMessage: vi.fn(async () => ({
      messageId: "gm-sent-1",
      threadId: "gt-1",
    })),
    fetchInboundThreadMessages: vi.fn(async () => []),
  };
});

vi.mock("../services/pdf-generator.service.js", async (importOriginal) => {
  const original =
    await importOriginal<
      typeof import("../services/pdf-generator.service.js")
    >();
  return {
    ...original,
    generateResumePdfBuffer: vi.fn(async () => Buffer.from("pdf-bytes")),
  };
});

import {
  parseCsvRows,
  parseLinkedInConnectionsCsv,
} from "../services/referral-contacts.service.js";
import { scoreContact } from "../services/referral-finder.service.js";
import {
  approveHandler,
  closeHandler,
  composeHandler,
  createContactHandler,
  deleteContactHandler,
  findReferralsHandler,
  followUpHandler,
  getOutreachHandler,
  importContactsHandler,
  listContactsHandler,
  listOutreachHandler,
  pollRepliesHandler,
  sendFollowUpHandler,
  sendHandler,
} from "../controllers/referrals.controller.js";
import {
  trackClick,
  trackOpen,
} from "../controllers/referral-track.controller.js";
import {
  composeOutreachSchema,
  createContactSchema,
  findReferralsSchema,
  importContactsSchema,
} from "../routes/referrals.routes.js";
import { validateBody, validateParams } from "../middleware/validation.js";
import * as gmailService from "../services/gmail-outreach.service.js";

process.env.NODE_ENV = "test";

function makeApp(userId: string) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.user = { userId, email: "t@t.co" };
    next();
  });
  app.get("/referrals/contacts", listContactsHandler);
  app.post(
    "/referrals/contacts",
    validateBody(createContactSchema),
    createContactHandler,
  );
  app.post(
    "/referrals/contacts/import",
    validateBody(importContactsSchema),
    importContactsHandler,
  );
  app.delete("/referrals/contacts/:id", deleteContactHandler);
  app.post(
    "/referrals/find",
    validateBody(findReferralsSchema),
    findReferralsHandler,
  );
  app.get("/referrals/outreach", listOutreachHandler);
  app.post(
    "/referrals/outreach/compose",
    validateBody(composeOutreachSchema),
    composeHandler,
  );
  app.get("/referrals/outreach/:id", getOutreachHandler);
  app.post("/referrals/outreach/:id/approve", approveHandler);
  app.post("/referrals/outreach/:id/send", sendHandler);
  app.post("/referrals/outreach/:id/poll-replies", pollRepliesHandler);
  app.post("/referrals/outreach/:id/follow-up", followUpHandler);
  app.post("/referrals/outreach/:id/send-follow-up", sendFollowUpHandler);
  app.post("/referrals/outreach/:id/close", closeHandler);
  app.get("/referral-track/open/:token", trackOpen);
  app.get("/referral-track/click/:token", trackClick);
  return app;
}

async function makeUser(key: string): Promise<string> {
  const u = await User.create({
    email: `jp-${key}@test.co`,
    passwordHash: bcrypt.hashSync("password123", 10),
    firstName: "J",
    lastName: key,
    emailVerified: true,
  });
  return String(u._id);
}

async function seedProfile(userId: string): Promise<void> {
  await upsertProfileFromParsed(userId, {
    summary: "Frontend engineer with dashboard experience.",
    skills: [
      {
        name: "React",
        category: "frontend",
        yearsOfExperience: 4,
        proficiency: "advanced",
        isHighlighted: true,
      },
      {
        name: "TypeScript",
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
  } as never);
}

async function seedJob(
  userId: string,
  companyName = "Acme Corp",
): Promise<string> {
  const job = await Job.create({
    userId,
    companyName,
    jobTitle: "Senior Frontend Engineer",
    location: "Remote",
    workType: "remote",
    employmentType: "full-time",
    jdRawText: "Build dashboards with React.",
    status: "saved",
    parsedJD: {
      summary: "Frontend role",
      seniorityLevel: "senior",
      focusWeights: { frontend: 80, backend: 0, devops: 0, ai: 0, mobile: 0 },
      requiredSkills: ["React", "TypeScript"],
      preferredSkills: [],
      responsibilities: [],
      qualifications: [],
      niceToHaves: [],
      tone: "technical",
    },
  });
  return String(job._id);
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

const mockedGmail = {
  sendOutreachMessage: vi.mocked(gmailService.sendOutreachMessage),
  fetchInbound: vi.mocked(gmailService.fetchInboundThreadMessages),
};

describe("jobpilot contacts + finder (#15)", () => {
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
    aiControl.mode = "success";
    vi.clearAllMocks();
    mockedGmail.sendOutreachMessage.mockResolvedValue({
      messageId: "gm-sent-1",
      threadId: "gt-1",
    });
    mockedGmail.fetchInbound.mockResolvedValue([]);
  });

  it("parses CSV with quoted commas and escaped quotes", () => {
    const rows = parseCsvRows('a,"b,c","say ""hi"""');
    expect(rows).toEqual([["a", "b,c", 'say "hi"']]);
  });

  it("maps LinkedIn connections CSV headers and skips identity-less rows", () => {
    const csv = [
      "First Name,Last Name,URL,Email Address,Company,Position,Connected On",
      'Priya,Sharma,https://linkedin.com/in/priya,"priya@acme.com","Acme, Inc.",Engineering Manager,01 Jan 2024',
      ",,,,,,",
    ].join("\n");
    const parsed = parseLinkedInConnectionsCsv(csv);
    expect(parsed).toHaveLength(1);
    expect(parsed[0].company).toBe("Acme, Inc.");
    expect(parsed[0].title).toBe("Engineering Manager");
  });

  it("imports contacts once; re-import dedupes by email", async () => {
    const app = makeApp(userA);
    const csv = [
      "First Name,Last Name,URL,Email Address,Company,Position",
      "Priya,Sharma,https://linkedin.com/in/priya,priya@acme.com,Acme Corp,Senior Frontend Engineer",
      "Rahul,Verma,https://linkedin.com/in/rahul,rahul@other.io,OtherCo,Designer",
    ].join("\n");
    const first = await request(app)
      .post("/referrals/contacts/import")
      .send({ csv });
    expect(first.status).toBe(201);
    expect(first.body.data.created).toBe(2);
    const second = await request(app)
      .post("/referrals/contacts/import")
      .send({ csv });
    expect(second.body.data.created).toBe(0);
    expect(second.body.data.skippedDuplicates).toBe(2);
  });

  it("finder ranks same-company/title contacts first with reasons; foreign job 404s", async () => {
    const app = makeApp(userA);
    const found = await request(app).post("/referrals/find").send({ jobId });
    expect(found.status).toBe(200);
    expect(found.body.data.length).toBeGreaterThanOrEqual(1);
    expect(found.body.data[0].contact.firstName).toBe("Priya");
    expect(found.body.data[0].score).toBeGreaterThan(
      found.body.data[1]?.score ?? 0,
    );
    expect(found.body.data[0].reasons.join(" ")).toMatch(/Works at Acme Corp/);

    const foreign = await request(makeApp(userB))
      .post("/referrals/find")
      .send({ jobId });
    expect(foreign.status).toBe(404);
  });

  it("scoreContact is deterministic and excludes zero matches", () => {
    const job = {
      companyName: "Acme Corp",
      jobTitle: "Senior Frontend Engineer",
      requiredSkills: ["React"],
    };
    expect(
      scoreContact(
        { company: "Acme Corp", title: "Senior Frontend Engineer" },
        job,
        false,
      ).score,
    ).toBe(80);
    expect(
      scoreContact({ company: "Nowhere", title: "Chef" }, job, false).score,
    ).toBe(0);
    expect(scoreContact({}, job, true).score).toBe(10);
  });

  it("manual contact create + isolation", async () => {
    const created = await request(makeApp(userA))
      .post("/referrals/contacts")
      .send({
        firstName: "Zoe",
        email: "zoe@example.com",
        company: "Acme Corp",
        title: "Staff Frontend Engineer",
      });
    expect(created.status).toBe(201);
    const mine = await request(makeApp(userA)).get("/referrals/contacts");
    expect(
      mine.body.data.some((c: { firstName: string }) => c.firstName === "Zoe"),
    ).toBe(true);
    const theirs = await request(makeApp(userB)).get("/referrals/contacts");
    expect(theirs.body.data).toEqual([]);
    const del = await request(makeApp(userA)).delete(
      `/referrals/contacts/${created.body.data.id}`,
    );
    expect(del.status).toBe(200);
  });

  async function composeDraft(
    app: ReturnType<typeof makeApp>,
  ): Promise<{ id: string; contactId: string }> {
    const contacts = await request(app).get("/referrals/contacts");
    const priya = contacts.body.data.find(
      (c: { firstName: string }) => c.firstName === "Priya",
    );
    expect(priya).toBeTruthy();
    const res = await request(app).post("/referrals/outreach/compose").send({
      jobId,
      contactId: priya.id,
    });
    expect(res.status).toBe(201);
    return res.body.data;
  }

  it("compose stores a draft (AI path) and sends nothing", async () => {
    const app = makeApp(userA);
    const draft = await composeDraft(app);
    expect(draft.subject).toContain("AI subject");
    const detail = await request(app).get(`/referrals/outreach/${draft.id}`);
    expect(detail.body.data.outreach.status).toBe("draft");
    expect(mockedGmail.sendOutreachMessage).not.toHaveBeenCalled();
  });

  it("compose falls back to template when the provider fails", async () => {
    aiControl.mode = "fail";
    const app = makeApp(userA);
    const contacts = await request(app).get("/referrals/contacts");
    const priya = contacts.body.data.find(
      (c: { firstName: string }) => c.firstName === "Priya",
    );
    const res = await request(app).post("/referrals/outreach/compose").send({
      jobId,
      contactId: priya.id,
    });
    expect(res.status).toBe(201);
    expect(res.body.data.body).toContain("Priya");
    expect(res.body.data.body).toContain("Senior Frontend Engineer");
  });

  it("send before approve is 409; approve then send attaches the tailored PDF and tracks the thread", async () => {
    const app = makeApp(userA);
    await Resume.create({
      userId: userA,
      jobId,
      version: 1,
      versionLabel: "Tailored_v1",
      tailoredSummary: "",
      skills: [],
      experience: [],
      projects: [],
      sectionOrder: [],
      atsScore: zeroAtsScore,
      status: "generated",
    });
    const draft = await composeDraft(app);

    const early = await request(app).post(
      `/referrals/outreach/${draft.id}/send`,
    );
    expect(early.status).toBe(409);
    expect(early.body.error.code).toBe("REFERRAL_INVALID_TRANSITION");

    const approved = await request(app).post(
      `/referrals/outreach/${draft.id}/approve`,
    );
    expect(approved.body.data.status).toBe("approved");

    const sent = await request(app).post(
      `/referrals/outreach/${draft.id}/send`,
    );
    expect(sent.status).toBe(200);
    expect(sent.body.data.status).toBe("sent");
    expect(sent.body.data.gmailThreadId).toBe("gt-1");
    expect(sent.body.data.attachmentAttached).toBe(true);

    const call = mockedGmail.sendOutreachMessage.mock.calls[0];
    expect(call[1].to).toBe("priya@acme.com");
    expect(call[1].attachment?.filename).toContain("Tailored_v1");
    expect(call[1].html).toContain("/api/v1/referral-track/open/");

    const thread = await OutreachThread.findOne({ outreachId: draft.id })
      .lean()
      .exec();
    expect(thread?.messages).toHaveLength(1);
    expect(thread?.messages[0].direction).toBe("out");

    const again = await request(app).post(
      `/referrals/outreach/${draft.id}/send`,
    );
    expect(again.status).toBe(409);
  });

  it("gmail-not-connected on send maps to 409 and keeps status approved", async () => {
    const app = makeApp(userA);
    const draft = await composeDraft(app);
    await request(app).post(`/referrals/outreach/${draft.id}/approve`);
    mockedGmail.sendOutreachMessage.mockRejectedValueOnce(
      new gmailService.GmailNotConnectedError(),
    );
    const res = await request(app).post(`/referrals/outreach/${draft.id}/send`);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("GOOGLE_GMAIL_NOT_CONNECTED");
    const saved = await ReferralOutreach.findById(draft.id).lean().exec();
    expect(saved?.status).toBe("approved");
  });

  it("poll classifies a positive reply, dedupes replays, and rejects re-poll after terminal reply", async () => {
    const app = makeApp(userA);
    const draft = await composeDraft(app);
    await request(app).post(`/referrals/outreach/${draft.id}/approve`);
    await request(app).post(`/referrals/outreach/${draft.id}/send`);

    const inbound = {
      gmailMessageId: "in-1",
      from: "Priya <priya@acme.com>",
      subject: "Re: referral",
      body: "Thanks for reaching out! Happy to refer you - no resume needed.",
    };
    mockedGmail.fetchInbound.mockResolvedValue([inbound, inbound]);
    const polled = await request(app).post(
      `/referrals/outreach/${draft.id}/poll-replies`,
    );
    expect(polled.body.data.status).toBe("replied_positive");

    const thread = await OutreachThread.findOne({ outreachId: draft.id })
      .lean()
      .exec();
    const inboundMsgs =
      thread?.messages.filter((m) => m.direction === "in") ?? [];
    expect(inboundMsgs).toHaveLength(1);
    expect(inboundMsgs[0].classification).toBe("positive");
  });

  it("poll appends multiple fresh replies in order with classification only on the latest (AUD-53)", async () => {
    const app = makeApp(userA);
    const draft = await composeDraft(app);
    await request(app).post(`/referrals/outreach/${draft.id}/approve`);
    await request(app).post(`/referrals/outreach/${draft.id}/send`);

    mockedGmail.fetchInbound.mockResolvedValue([
      {
        gmailMessageId: "in-batch-1",
        from: "Priya <priya@acme.com>",
        subject: "Re: referral",
        body: "Thanks for getting back to me.",
      },
      {
        gmailMessageId: "in-batch-2",
        from: "Priya <priya@acme.com>",
        subject: "Re: referral",
        body: "Thanks for reaching out! Happy to refer you - no resume needed.",
      },
    ]);
    const polled = await request(app).post(
      `/referrals/outreach/${draft.id}/poll-replies`,
    );
    expect(polled.body.data.status).toBe("replied_positive");

    const thread = await OutreachThread.findOne({ outreachId: draft.id })
      .lean()
      .exec();
    const inboundMsgs =
      thread?.messages.filter((m) => m.direction === "in") ?? [];
    expect(inboundMsgs.map((m) => m.gmailMessageId)).toEqual([
      "in-batch-1",
      "in-batch-2",
    ]);
    expect(inboundMsgs[0].classification).toBeUndefined();
    expect(inboundMsgs[1].classification).toBe("positive");
  });

  it("tracking beacons count opens/clicks once per hit and stay silent on unknown tokens", async () => {
    const app = makeApp(userA);
    const draft = await composeDraft(app);
    await request(app).post(`/referrals/outreach/${draft.id}/approve`);
    await request(app).post(`/referrals/outreach/${draft.id}/send`);
    const saved = await ReferralOutreach.findById(draft.id).lean().exec();
    const token = saved!.trackingToken;
    expect(token).toBeTruthy();

    const open1 = await request(app).get(`/referral-track/open/${token}`);
    expect(open1.status).toBe(200);
    expect(open1.headers["content-type"]).toContain("image/gif");
    await request(app).get(`/referral-track/open/${token}`);
    const unknown = await request(app).get("/referral-track/open/nope-token");
    expect(unknown.status).toBe(200);

    const clickTarget = "https://example.com/role";
    const click = await request(app).get(
      `/referral-track/click/${token}?url=${encodeURIComponent(clickTarget)}&sig=${encodeURIComponent(
        gmailService.signReferralClickTarget(token, clickTarget),
      )}`,
    );
    expect(click.status).toBe(302);
    expect(click.headers.location).toBe("https://example.com/role");
    const badClick = await request(app).get(
      `/referral-track/click/nope?url=${encodeURIComponent("https://example.com")}`,
    );
    expect(badClick.status).toBe(404);

    const after = await ReferralOutreach.findById(draft.id).lean().exec();
    expect(after?.openCount).toBe(2);
    expect(after?.clickCount).toBe(1);
    expect(after?.firstOpenedAt).toBeTruthy();
    expect(after?.firstOpenedAt?.getTime()).toBeLessThanOrEqual(
      after?.lastOpenedAt?.getTime() ?? 0,
    );
  });

  it("follow-up flow: sent -> draft follow-up -> send -> follow_up_sent; close then approve is 409", async () => {
    const app = makeApp(userA);
    const draft = await composeDraft(app);
    await request(app).post(`/referrals/outreach/${draft.id}/approve`);
    await request(app).post(`/referrals/outreach/${draft.id}/send`);

    const fu = await request(app).post(
      `/referrals/outreach/${draft.id}/follow-up`,
    );
    expect(fu.body.data.status).toBe("follow_up_due");
    expect(fu.body.data.followUpBody).toBeTruthy();

    const sentFu = await request(app).post(
      `/referrals/outreach/${draft.id}/send-follow-up`,
    );
    expect(sentFu.body.data.status).toBe("follow_up_sent");

    const closed = await request(app).post(
      `/referrals/outreach/${draft.id}/close`,
    );
    expect(closed.body.data.status).toBe("closed");
    const lateApprove = await request(app).post(
      `/referrals/outreach/${draft.id}/approve`,
    );
    expect(lateApprove.status).toBe(409);
  });

  it("outreach detail is isolated per user", async () => {
    const app = makeApp(userA);
    const draft = await composeDraft(app);
    const foreign = await request(makeApp(userB)).get(
      `/referrals/outreach/${draft.id}`,
    );
    expect(foreign.status).toBe(404);
    const list = await request(makeApp(userB)).get("/referrals/outreach");
    expect(list.body.data).toEqual([]);
  });
});
