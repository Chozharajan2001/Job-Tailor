import { Request, Response } from "express";
import {
  createContact,
  deleteContact,
  importContacts,
  listContacts,
  parseLinkedInConnectionsCsv,
  ContactNotFoundError,
} from "../services/referral-contacts.service.js";
import {
  findReferralsForJob,
  JobNotFoundForReferralError,
} from "../services/referral-finder.service.js";
import {
  approveOutreach,
  closeOutreach,
  composeForJob,
  createFollowUp,
  getOutreachDetail,
  listOutreach,
  pollOutreachReplies,
  sendFollowUp,
  sendOutreach,
  OutreachNotFoundError,
  InvalidOutreachTransitionError,
  JobNotFoundForOutreachError,
} from "../services/referral-outreach.service.js";
import { GmailNotConnectedError } from "../services/gmail-outreach.service.js";
import { GoogleDisconnectedError } from "../services/google-connection.service.js";

function clientContact(c: Record<string, unknown>): Record<string, unknown> {
  return {
    id: String(c._id ?? ""),
    firstName: c.firstName,
    lastName: c.lastName ?? null,
    email: c.email ?? null,
    linkedinUrl: c.linkedinUrl ?? null,
    company: c.company ?? null,
    title: c.title ?? null,
    notes: c.notes ?? null,
    source: c.source,
    lastContactedAt: c.lastContactedAt ?? null,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
  };
}

function clientOutreach(o: Record<string, unknown>): Record<string, unknown> {
  return {
    id: String(o._id ?? ""),
    contactId: String(o.contactId ?? ""),
    jobId: o.jobId ? String(o.jobId) : null,
    applicationId: o.applicationId ? String(o.applicationId) : null,
    status: o.status,
    subject: o.subject,
    body: o.body,
    followUpBody: o.followUpBody ?? null,
    autoAnswerBody: o.autoAnswerBody ?? null,
    gmailThreadId: o.gmailThreadId ?? null,
    hasGmailMessage: Boolean(o.gmailMessageId),
    openCount: o.openCount ?? 0,
    clickCount: o.clickCount ?? 0,
    firstOpenedAt: o.firstOpenedAt ?? null,
    firstClickedAt: o.firstClickedAt ?? null,
    attachmentAttached: Boolean(o.attachmentAttached),
    sentAt: o.sentAt ?? null,
    followUpDueAt: o.followUpDueAt ?? null,
    createdAt: o.createdAt,
    updatedAt: o.updatedAt,
  };
}

function sendError(res: Response, err: unknown): void {
  if (
    err instanceof ContactNotFoundError ||
    err instanceof OutreachNotFoundError
  ) {
    res.status(404).json({
      success: false,
      error: { code: err.code, message: err.message },
    });
    return;
  }
  if (
    err instanceof JobNotFoundForReferralError ||
    err instanceof JobNotFoundForOutreachError
  ) {
    res.status(404).json({
      success: false,
      error: { code: err.code, message: err.message },
    });
    return;
  }
  if (err instanceof InvalidOutreachTransitionError) {
    res.status(409).json({
      success: false,
      error: { code: err.code, message: err.message },
    });
    return;
  }
  if (
    err instanceof GmailNotConnectedError ||
    err instanceof GoogleDisconnectedError
  ) {
    res.status(409).json({
      success: false,
      error: { code: err.code, message: err.message },
    });
    return;
  }
  const code = (err as { code?: string })?.code;
  if (code === "PROFILE_REQUIRED") {
    res.status(400).json({
      success: false,
      error: { code, message: (err as Error).message },
    });
    return;
  }
  throw err;
}

/** GET /referrals/contacts */
export async function listContactsHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const contacts = await listContacts(req.user!.userId);
  res.json({
    success: true,
    data: contacts.map((c) =>
      clientContact(c as unknown as Record<string, unknown>),
    ),
  });
}

/** POST /referrals/contacts - manual add (incl. pasted LinkedIn profile URL). */
export async function createContactHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const contact = await createContact(req.user!.userId, req.body);
  res.status(201).json({
    success: true,
    data: clientContact(contact.toObject() as Record<string, unknown>),
  });
}

/** POST /referrals/contacts/import { csv } - LinkedIn connections CSV export. */
export async function importContactsHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const rows = parseLinkedInConnectionsCsv(String(req.body.csv ?? ""));
  const result = await importContacts(req.user!.userId, rows);
  res.status(201).json({
    success: true,
    data: {
      created: result.created,
      skippedDuplicates: result.skippedDuplicates,
      skippedInvalid: result.skippedInvalid,
      contacts: result.contacts.map((c) =>
        clientContact(c.toObject() as Record<string, unknown>),
      ),
    },
  });
}

/** DELETE /referrals/contacts/:id */
export async function deleteContactHandler(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    await deleteContact(req.user!.userId, String(req.params.id));
    res.json({ success: true, data: { deleted: true } });
  } catch (err) {
    sendError(res, err);
  }
}

/** POST /referrals/find { jobId } - ranked contacts for a job. */
export async function findReferralsHandler(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const matches = await findReferralsForJob(
      req.user!.userId,
      String(req.body.jobId),
    );
    res.json({
      success: true,
      data: matches.map((m) => ({
        contact: clientContact(m.contact as unknown as Record<string, unknown>),
        score: m.score,
        reasons: m.reasons,
      })),
    });
  } catch (err) {
    sendError(res, err);
  }
}

/** POST /referrals/outreach/compose { jobId, contactId } - draft pitch, sends nothing. */
export async function composeHandler(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const outreach = await composeForJob(req.user!.userId, {
      jobId: String(req.body.jobId),
      contactId: String(req.body.contactId),
    });
    res.status(201).json({
      success: true,
      data: clientOutreach(outreach.toObject() as Record<string, unknown>),
    });
  } catch (err) {
    sendError(res, err);
  }
}

/** GET /referrals/outreach */
export async function listOutreachHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const items = await listOutreach(req.user!.userId);
  res.json({
    success: true,
    data: items.map((o) =>
      clientOutreach(o as unknown as Record<string, unknown>),
    ),
  });
}

/** GET /referrals/outreach/:id - outreach + thread messages. */
export async function getOutreachHandler(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const detail = await getOutreachDetail(
      req.user!.userId,
      String(req.params.id),
    );
    res.json({
      success: true,
      data: {
        outreach: clientOutreach(
          detail.outreach.toObject() as Record<string, unknown>,
        ),
        messages: detail.thread.messages,
      },
    });
  } catch (err) {
    sendError(res, err);
  }
}

function outreachAction(
  action: (userId: string, id: string) => Promise<unknown>,
) {
  return async (req: Request, res: Response): Promise<void> => {
    try {
      const updated = (await action(
        req.user!.userId,
        String(req.params.id),
      )) as { toObject(): Record<string, unknown> };
      res.json({ success: true, data: clientOutreach(updated.toObject()) });
    } catch (err) {
      sendError(res, err);
    }
  };
}

export const approveHandler = outreachAction(approveOutreach);
export const sendHandler = outreachAction(sendOutreach);
export const pollRepliesHandler = outreachAction(pollOutreachReplies);
export const followUpHandler = outreachAction(createFollowUp);
export const sendFollowUpHandler = outreachAction(sendFollowUp);
export const closeHandler = outreachAction(closeOutreach);
