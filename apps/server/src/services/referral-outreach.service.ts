import { randomBytes } from "crypto";
import { Job } from "../models/Job.model.js";
import { Profile } from "../models/Profile.model.js";
import { Resume } from "../models/Resume.model.js";
import {
  ReferralOutreach,
  type IReferralOutreach,
  type ReferralOutreachStatus,
} from "../models/ReferralOutreach.model.js";
import { OutreachThread } from "../models/OutreachThread.model.js";
import { ReferralContact } from "../models/ReferralContact.model.js";
import { getContact } from "./referral-contacts.service.js";
import {
  composeFollowUp,
  composeOutreach,
} from "./outreach-composer.service.js";
import {
  buildTrackedHtml,
  classifyReply,
  fetchInboundThreadMessages,
  sendOutreachMessage,
  GmailNotConnectedError,
} from "./gmail-outreach.service.js";
import { generateResumePdfBuffer } from "./pdf-generator.service.js";

/**
 * Outreach lifecycle orchestrator (#15 JobPilot).
 * Invariants: a pitch is approved by the user before any send; reply
 * auto-answers are stored drafts awaiting approval (sent only via
 * the follow-up send path after review in the UI); every Gmail call
 * goes through gmail-outreach.service (scope-gated, testing mode).
 */
export class OutreachNotFoundError extends Error {
  readonly code = "OUTREACH_NOT_FOUND";
  constructor() {
    super("Outreach not found.");
    this.name = "OutreachNotFoundError";
  }
}

export class InvalidOutreachTransitionError extends Error {
  readonly code = "REFERRAL_INVALID_TRANSITION";
  constructor(action: string, status: string) {
    super(`Cannot ${action} an outreach in status "${status}".`);
    this.name = "InvalidOutreachTransitionError";
  }
}

export class JobNotFoundForOutreachError extends Error {
  readonly code = "JOB_NOT_FOUND";
  constructor() {
    super("Job not found.");
    this.name = "JobNotFoundForOutreachError";
  }
}

export class ProfileRequiredError extends Error {
  readonly code = "PROFILE_REQUIRED";
  constructor() {
    super(
      "Build your master profile first - outreach pitches are written from it.",
    );
    this.name = "ProfileRequiredError";
  }
}

const ALLOWED: Record<string, ReferralOutreachStatus[]> = {
  approve: ["draft"],
  send: ["approved"],
  pollReplies: ["sent", "follow_up_sent", "replied_question"],
  followUp: ["sent", "follow_up_due", "replied_question"],
  sendFollowUp: ["follow_up_due"],
  close: [
    "draft",
    "approved",
    "sent",
    "replied_positive",
    "replied_negative",
    "replied_question",
    "follow_up_due",
    "follow_up_sent",
  ],
};

function assertTransition(
  action: keyof typeof ALLOWED,
  outreach: IReferralOutreach,
): void {
  if (!ALLOWED[action].includes(outreach.status)) {
    throw new InvalidOutreachTransitionError(action, outreach.status);
  }
}

async function getOutreachDoc(
  userId: string,
  outreachId: string,
): Promise<IReferralOutreach> {
  const outreach = await ReferralOutreach.findOne({
    _id: outreachId,
    userId,
  }).exec();
  if (!outreach) throw new OutreachNotFoundError();
  return outreach;
}

async function ensureThread(userId: string, outreachId: string): Promise<void> {
  await OutreachThread.updateOne(
    { outreachId },
    { $setOnInsert: { outreachId, userId, messages: [] } },
    { upsert: true },
  ).exec();
}

type OutreachMessageInput = {
  direction: "in" | "out";
  body: string;
  gmailMessageId?: string;
  classification?: "positive" | "negative" | "question";
};

async function appendMessage(
  userId: string,
  outreachId: string,
  message: OutreachMessageInput,
): Promise<void> {
  await ensureThread(userId, outreachId);
  await OutreachThread.updateOne(
    { outreachId, userId },
    { $push: { messages: { ...message, createdAt: new Date() } } },
  ).exec();
}

/**
 * AUD-53: append many messages in ONE $push/$each instead of one
 * ensureThread + updateOne per message. This is safe where a plain
 * Promise.all of appendMessage calls would not be: ensureThread runs
 * exactly once (no per-message thread-creation upserts racing each
 * other), the $each array order is the append order (MongoDB appends
 * $each elements in the given order in a single atomic update), and
 * each element still gets its own createdAt assigned in array order.
 */
async function appendMessages(
  userId: string,
  outreachId: string,
  messages: OutreachMessageInput[],
): Promise<void> {
  if (messages.length === 0) return;
  await ensureThread(userId, outreachId);
  await OutreachThread.updateOne(
    { outreachId, userId },
    {
      $push: {
        messages: {
          $each: messages.map((m) => ({ ...m, createdAt: new Date() })),
        },
      },
    },
  ).exec();
}

const FOLLOW_UP_DELAY_MS = 4 * 24 * 60 * 60 * 1000;

/** Compose a draft pitch for (job, contact). Sends nothing. */
export async function composeForJob(
  userId: string,
  input: { jobId: string; contactId: string },
): Promise<IReferralOutreach> {
  const job = await Job.findOne({ _id: input.jobId, userId }).exec();
  if (!job) throw new JobNotFoundForOutreachError();
  const contact = await getContact(userId, input.contactId);
  const profile = await Profile.findOne({ userId }).exec();
  if (!profile) throw new ProfileRequiredError();

  const composed = await composeOutreach(profile, job, contact);
  const outreach = await ReferralOutreach.create({
    userId,
    contactId: contact._id,
    jobId: job._id,
    status: "draft",
    subject: composed.subject,
    body: composed.body,
    trackingToken: randomBytes(24).toString("hex"),
  });
  await ensureThread(userId, String(outreach._id));
  return outreach;
}

export async function approveOutreach(
  userId: string,
  outreachId: string,
): Promise<IReferralOutreach> {
  const outreach = await getOutreachDoc(userId, outreachId);
  assertTransition("approve", outreach);
  outreach.status = "approved";
  await outreach.save();
  return outreach;
}

async function tailoredPdfAttachment(
  userId: string,
  outreach: IReferralOutreach,
): Promise<
  { filename: string; content: Buffer; contentType: string } | undefined
> {
  if (!outreach.jobId) return undefined;
  const resume = await Resume.findOne({
    userId,
    jobId: outreach.jobId,
  })
    .sort({ createdAt: -1 })
    .exec();
  if (!resume) return undefined;
  try {
    const content = await generateResumePdfBuffer(resume);
    return {
      filename: `${(resume.versionLabel || "resume").replace(/[^\w-]+/g, "_")}.pdf`,
      content,
      contentType: "application/pdf",
    };
  } catch {
    return undefined;
  }
}

/** Send the approved pitch (with tracked HTML + tailored PDF when available). */
export async function sendOutreach(
  userId: string,
  outreachId: string,
): Promise<IReferralOutreach> {
  const outreach = await getOutreachDoc(userId, outreachId);
  assertTransition("send", outreach);
  const contact = await getContact(userId, String(outreach.contactId));
  if (!contact.email) {
    throw new InvalidOutreachTransitionError(
      "send (contact has no email address)",
      outreach.status,
    );
  }
  const attachment = await tailoredPdfAttachment(userId, outreach);
  const result = await sendOutreachMessage(userId, {
    to: contact.email,
    subject: outreach.subject,
    text: outreach.body,
    html: buildTrackedHtml(outreach.body, outreach.trackingToken),
    attachment,
  });
  const now = new Date();
  outreach.status = "sent";
  outreach.gmailMessageId = result.messageId || undefined;
  outreach.gmailThreadId = result.threadId || undefined;
  outreach.attachmentAttached = Boolean(attachment);
  outreach.sentAt = now;
  outreach.followUpDueAt = new Date(now.getTime() + FOLLOW_UP_DELAY_MS);
  await outreach.save();
  await appendMessage(userId, String(outreach._id), {
    direction: "out",
    body: outreach.body,
    gmailMessageId: result.messageId || undefined,
  });
  await ReferralContact.updateOne(
    { _id: contact._id, userId },
    { $set: { lastContactedAt: now } },
  ).exec();
  return outreach;
}

/**
 * Poll Gmail for replies on this outreach's thread, append new
 * inbound messages, classify the latest, and (for questions) store
 * a profile-grounded draft answer. Never sends anything.
 */
export async function pollOutreachReplies(
  userId: string,
  outreachId: string,
): Promise<IReferralOutreach> {
  const outreach = await getOutreachDoc(userId, outreachId);
  assertTransition("pollReplies", outreach);
  if (!outreach.gmailThreadId) return outreach;

  const inbound = await fetchInboundThreadMessages(
    userId,
    outreach.gmailThreadId,
  );
  if (inbound.length === 0) return outreach;

  const thread = await OutreachThread.findOne({
    outreachId: outreach._id,
    userId,
  })
    .lean()
    .exec();
  const seen = new Set(
    (thread?.messages ?? [])
      .map((m) => m.gmailMessageId)
      .filter(Boolean) as string[],
  );
  const fresh: typeof inbound = [];
  for (const m of inbound) {
    if (!m.gmailMessageId || seen.has(m.gmailMessageId)) continue;
    seen.add(m.gmailMessageId);
    fresh.push(m);
  }
  if (fresh.length === 0) return outreach;

  const contact = await getContact(userId, String(outreach.contactId));
  const profile = await Profile.findOne({ userId }).exec();
  const job = outreach.jobId
    ? await Job.findOne({ _id: outreach.jobId, userId }).lean().exec()
    : null;

  const latest = fresh[fresh.length - 1];
  const classified = profile
    ? await classifyReply(
        latest.body,
        {
          contactFirstName: contact.firstName,
          companyName: job?.companyName ?? contact.company ?? "",
          jobTitle: job?.jobTitle ?? "",
        },
        profile,
      )
    : { classification: "question" as const, answerBody: undefined };

  // AUD-53: one batched $push/$each for all fresh messages (order and
  // the latest-only classification preserved; see appendMessages).
  await appendMessages(
    userId,
    String(outreach._id),
    fresh.map((message) => ({
      direction: "in" as const,
      body: message.body,
      gmailMessageId: message.gmailMessageId,
      classification:
        message === latest ? classified.classification : undefined,
    })),
  );

  outreach.status =
    classified.classification === "positive"
      ? "replied_positive"
      : classified.classification === "negative"
        ? "replied_negative"
        : "replied_question";
  if (classified.answerBody) outreach.autoAnswerBody = classified.answerBody;
  await outreach.save();
  return outreach;
}

/** Create the follow-up pitch draft (or reuse a stored auto-answer). */
export async function createFollowUp(
  userId: string,
  outreachId: string,
): Promise<IReferralOutreach> {
  const outreach = await getOutreachDoc(userId, outreachId);
  assertTransition("followUp", outreach);
  if (!outreach.followUpBody) {
    const contact = await getContact(userId, String(outreach.contactId));
    const profile = await Profile.findOne({ userId }).exec();
    if (!profile) throw new ProfileRequiredError();
    const job = outreach.jobId
      ? await Job.findOne({ _id: outreach.jobId, userId }).exec()
      : null;
    outreach.followUpBody =
      outreach.status === "replied_question" && outreach.autoAnswerBody
        ? outreach.autoAnswerBody
        : job
          ? await composeFollowUp(profile, job, contact)
          : outreach.body;
  }
  outreach.status = "follow_up_due";
  await outreach.save();
  return outreach;
}

/** Send the stored follow-up (or auto-answer) pitch. */
export async function sendFollowUp(
  userId: string,
  outreachId: string,
): Promise<IReferralOutreach> {
  const outreach = await getOutreachDoc(userId, outreachId);
  assertTransition("sendFollowUp", outreach);
  const contact = await getContact(userId, String(outreach.contactId));
  if (!contact.email || !outreach.followUpBody) {
    throw new InvalidOutreachTransitionError(
      "send-follow-up (missing email or follow-up body)",
      outreach.status,
    );
  }
  const subject = outreach.subject.startsWith("Re:")
    ? outreach.subject
    : `Re: ${outreach.subject}`;
  const result = await sendOutreachMessage(userId, {
    to: contact.email,
    subject,
    text: outreach.followUpBody,
    html: buildTrackedHtml(outreach.followUpBody, outreach.trackingToken),
  });
  outreach.status = "follow_up_sent";
  if (!outreach.gmailThreadId)
    outreach.gmailThreadId = result.threadId || undefined;
  await outreach.save();
  await appendMessage(userId, String(outreach._id), {
    direction: "out",
    body: outreach.followUpBody,
    gmailMessageId: result.messageId || undefined,
  });
  return outreach;
}

export async function closeOutreach(
  userId: string,
  outreachId: string,
): Promise<IReferralOutreach> {
  const outreach = await getOutreachDoc(userId, outreachId);
  assertTransition("close", outreach);
  outreach.status = "closed";
  await outreach.save();
  return outreach;
}

export async function listOutreach(
  userId: string,
): Promise<IReferralOutreach[]> {
  const items = await ReferralOutreach.find({ userId })
    .sort({ createdAt: -1 })
    .lean()
    .exec();
  return items as unknown as IReferralOutreach[];
}

export async function getOutreachDetail(
  userId: string,
  outreachId: string,
): Promise<{
  outreach: IReferralOutreach;
  thread: { messages: Array<Record<string, unknown>> };
}> {
  const outreach = await getOutreachDoc(userId, outreachId);
  const thread = await OutreachThread.findOne({
    outreachId: outreach._id,
    userId,
  })
    .lean()
    .exec();
  return {
    outreach,
    thread: {
      messages: (thread?.messages ?? []) as unknown as Array<
        Record<string, unknown>
      >,
    },
  };
}

// --- Public tracking beacons ---------------------------------------------------

export async function recordOpen(trackingToken: string): Promise<boolean> {
  const now = new Date();
  const res = await ReferralOutreach.updateOne(
    { trackingToken },
    {
      $inc: { openCount: 1 },
      $set: { lastOpenedAt: now },
    },
  ).exec();
  // firstOpenedAt is set exactly once (when still unset):
  await ReferralOutreach.updateOne(
    { trackingToken, firstOpenedAt: { $exists: false } },
    { $set: { firstOpenedAt: now } },
  ).exec();
  return (res.matchedCount ?? 0) > 0;
}

export async function recordClick(trackingToken: string): Promise<boolean> {
  const now = new Date();
  const res = await ReferralOutreach.updateOne(
    { trackingToken },
    {
      $inc: { clickCount: 1 },
      $set: { lastClickedAt: now },
    },
  ).exec();
  await ReferralOutreach.updateOne(
    { trackingToken, firstClickedAt: { $exists: false } },
    { $set: { firstClickedAt: now } },
  ).exec();
  return (res.matchedCount ?? 0) > 0;
}

export { GmailNotConnectedError };
