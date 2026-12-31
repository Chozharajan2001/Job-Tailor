import { createHmac, randomBytes, timingSafeEqual } from "crypto";
import { google, type gmail_v1 } from "googleapis";
import { z } from "zod";
import { config } from "../config/index.js";
import { GoogleConnection } from "../models/GoogleConnection.model.js";
import {
  getAuthedClient,
  GMAIL_SCOPES as GOOGLE_CONNECTION_GMAIL_SCOPES,
} from "./google-connection.service.js";
import { aiProviderManager } from "./ai-provider/provider-manager.js";
import type { IProfile } from "../models/Profile.model.js";

/**
 * Gmail transport for JobPilot outreach (#15, ADR 0005 option B):
 * testing-mode scopes gmail.compose + gmail.send + gmail.readonly
 * requested incrementally on the #23 Google connection. Sends only
 * ever happen for pitches the user explicitly approved in
 * referral-outreach.service.ts; classifier auto-answers are drafts
 * awaiting approval, never auto-sent.
 */
export const GMAIL_SCOPES = GOOGLE_CONNECTION_GMAIL_SCOPES;

export class GmailNotConnectedError extends Error {
  readonly code = "GOOGLE_GMAIL_NOT_CONNECTED";
  constructor() {
    super(
      "Gmail is not connected yet. Connect Google with Gmail access from Settings (or the JobPilot page) first.",
    );
    this.name = "GmailNotConnectedError";
  }
}

export function hasGmailScopes(scopes: string[] | undefined): boolean {
  if (!scopes) return false;
  return GMAIL_SCOPES.every((s) => scopes.includes(s));
}

export async function assertGmailConnected(userId: string): Promise<void> {
  const conn = await GoogleConnection.findOne({ userId }).lean().exec();
  if (!conn || conn.status !== "connected" || !hasGmailScopes(conn.scopes)) {
    throw new GmailNotConnectedError();
  }
}

async function getGmailClient(userId: string): Promise<gmail_v1.Gmail> {
  await assertGmailConnected(userId);
  const auth = await getAuthedClient(userId);
  return google.gmail({ version: "v1", auth });
}

/** Public origin used to build tracking-beacon URLs. */
export function apiBaseUrl(): string {
  if (config.publicApiUrl) return config.publicApiUrl;
  return `http://localhost:${config.port}`;
}

// --- Tracked HTML -----------------------------------------------------------

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Signed click targets (AUD-05): the redirect target travels in the
 * `url` query param, so it is HMAC-signed over {token, url} under a
 * purpose-prefixed payload, keyed with the existing JWT secret (the
 * same secret source the Google OAuth state and digest unsubscribe
 * tokens already use -- no new env var). A holder of a tracking token
 * can no longer swap in an arbitrary URL: unsigned, tampered, or
 * token-mismatched targets fail verification and never redirect.
 * Only https targets are signed/wrapped; http links stay plain text.
 * Links in already-sent mail carry no signature and will 404 -- an
 * accepted consequence of closing the open redirect.
 */
const REFERRAL_CLICK_PURPOSE = "referral-click:v1";

/** True only for absolute https URLs with a host and no smuggling chars. */
export function isHttpsRedirectTarget(url: string): boolean {
  if (!/^https:\/\//i.test(url)) return false;
  // Whitespace/control/backslash tricks (parser differentials) are
  // never legitimate in a pitch link emitted by buildTrackedHtml.
  // Char-code scan (not a control-char regex) keeps lint green.
  for (let i = 0; i < url.length; i++) {
    const code = url.charCodeAt(i);
    if (code === 0x5c || code <= 0x20 || code === 0x7f) return false;
  }
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && parsed.hostname.length > 0;
  } catch {
    return false;
  }
}

export function signReferralClickTarget(
  trackingToken: string,
  url: string,
): string {
  if (!config.jwt.secret) return "";
  const payload = JSON.stringify([REFERRAL_CLICK_PURPOSE, trackingToken, url]);
  return createHmac("sha256", config.jwt.secret)
    .update(payload, "utf8")
    .digest("base64url");
}

export function verifyReferralClickSignature(
  trackingToken: string,
  url: string,
  sig: unknown,
): boolean {
  if (typeof sig !== "string" || !sig || !config.jwt.secret) return false;
  const expected = signReferralClickTarget(trackingToken, url);
  if (!expected) return false;
  const givenBuf = Buffer.from(sig, "base64url");
  const expectedBuf = Buffer.from(expected, "base64url");
  return (
    givenBuf.length === expectedBuf.length &&
    timingSafeEqual(givenBuf, expectedBuf)
  );
}

/**
 * Plain-text pitch -> tracked HTML: https links are rewritten through
 * the click tracker (signed, see above) and a 1x1 open pixel is
 * appended. The visible link text stays the original URL.
 */
export function buildTrackedHtml(
  textBody: string,
  trackingToken: string,
  baseUrl: string = apiBaseUrl(),
): string {
  const linkify = (escaped: string): string =>
    escaped.replace(/https?:\/\/[^\s<]+/g, (url) => {
      // https-only (AUD-05): http targets are left as plain text --
      // never wrapped into a signed redirect the tracker would refuse.
      if (!isHttpsRedirectTarget(url)) return url;
      const sig = signReferralClickTarget(trackingToken, url);
      const signed = sig ? `&sig=${encodeURIComponent(sig)}` : "";
      return `<a href="${baseUrl}/api/v1/referral-track/click/${trackingToken}?url=${encodeURIComponent(url)}${signed}">${url}</a>`;
    });
  const paragraphs = textBody
    .split(/\n{2,}/)
    .map((para) => `<p>${linkify(escapeHtml(para)).replace(/\n/g, "<br>")}</p>`)
    .join("");
  const pixel = `<img src="${baseUrl}/api/v1/referral-track/open/${trackingToken}" width="1" height="1" alt="" style="display:none">`;
  return `<html><body>${paragraphs}${pixel}</body></html>`;
}

// --- MIME -------------------------------------------------------------------

export interface RawMessageInput {
  to: string;
  subject: string;
  text: string;
  html?: string;
  attachment?: { filename: string; content: Buffer; contentType: string };
}

function sanitizeHeader(value: string): string {
  return value.replace(/[\r\n]+/g, " ").trim();
}

/** Build a standards-shaped raw RFC822 message (no external deps). */
export function buildRawMessage(input: RawMessageInput): string {
  const boundary = `jobtailor_${randomBytes(12).toString("hex")}`;
  const headers = [
    `To: ${sanitizeHeader(input.to)}`,
    `Subject: ${sanitizeHeader(input.subject)}`,
    "MIME-Version: 1.0",
  ];
  const textPart = [
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    "",
    input.text,
  ];
  const parts: string[] = [];
  if (input.html || input.attachment) {
    headers.push(`Content-Type: multipart/mixed; boundary="${boundary}"`);
    parts.push(...textPart);
    if (input.html) {
      parts.push(
        `--${boundary}`,
        'Content-Type: text/html; charset="UTF-8"',
        "",
        input.html,
      );
    }
    if (input.attachment) {
      parts.push(
        `--${boundary}`,
        `Content-Type: ${input.attachment.contentType}; name="${sanitizeHeader(input.attachment.filename)}"`,
        "Content-Transfer-Encoding: base64",
        `Content-Disposition: attachment; filename="${sanitizeHeader(input.attachment.filename)}"`,
        "",
        input.attachment.content.toString("base64"),
      );
    }
    parts.push(`--${boundary}--`);
    return [...headers, "", ...parts].join("\r\n");
  }
  headers.push('Content-Type: text/plain; charset="UTF-8"');
  return [...headers, "", input.text].join("\r\n");
}

function encodeRaw(raw: string): string {
  return Buffer.from(raw, "utf8").toString("base64url");
}

export interface GmailSendResult {
  messageId: string;
  threadId: string;
}

/** Send immediately (caller has already secured explicit approval). */
export async function sendOutreachMessage(
  userId: string,
  input: RawMessageInput,
): Promise<GmailSendResult> {
  const gmail = await getGmailClient(userId);
  const res = await gmail.users.messages.send({
    userId: "me",
    requestBody: { raw: encodeRaw(buildRawMessage(input)) },
  });
  return {
    messageId: res.data.id ?? "",
    threadId: res.data.threadId ?? "",
  };
}

/** Create a Gmail draft (does not send). */
export async function createOutreachDraft(
  userId: string,
  input: RawMessageInput,
): Promise<GmailSendResult & { draftId: string }> {
  const gmail = await getGmailClient(userId);
  const res = await gmail.users.drafts.create({
    userId: "me",
    requestBody: { message: { raw: encodeRaw(buildRawMessage(input)) } },
  });
  return {
    draftId: res.data.id ?? "",
    messageId: res.data.message?.id ?? "",
    threadId: res.data.message?.threadId ?? "",
  };
}

// --- Thread reading + classification -----------------------------------------

export interface FetchedInboundMessage {
  gmailMessageId: string;
  from: string;
  subject: string;
  body: string;
}

function headerValue(
  headers: Array<{ name?: string | null; value?: string | null }> | undefined,
  name: string,
): string {
  const found = headers?.find(
    (h) => (h.name ?? "").toLowerCase() === name.toLowerCase(),
  );
  return found?.value ?? "";
}

function decodeBodyData(data: string | undefined): string {
  if (!data) return "";
  return Buffer.from(data, "base64url").toString("utf8");
}

function extractTextBody(
  payload: gmail_v1.Schema$MessagePart | undefined,
): string {
  if (!payload) return "";
  if (payload.body?.data) return decodeBodyData(payload.body.data);
  const parts = payload.parts ?? [];
  const plain = parts.find((p) => p.mimeType === "text/plain");
  if (plain) return extractTextBody(plain);
  for (const part of parts) {
    const text = extractTextBody(part);
    if (text) return text;
  }
  return "";
}

export async function fetchInboundThreadMessages(
  userId: string,
  threadId: string,
): Promise<FetchedInboundMessage[]> {
  const gmail = await getGmailClient(userId);
  const res = await gmail.users.threads.get({
    userId: "me",
    id: threadId,
    format: "full",
  });
  const messages = res.data.messages ?? [];
  const inbound: FetchedInboundMessage[] = [];
  for (const message of messages) {
    const labels = message.labelIds ?? [];
    const isSent = labels.includes("SENT");
    const isInbox = labels.includes("INBOX");
    if (isSent || !isInbox) continue;
    inbound.push({
      gmailMessageId: message.id ?? "",
      from: headerValue(message.payload?.headers, "From"),
      subject: headerValue(message.payload?.headers, "Subject"),
      body: extractTextBody(message.payload).trim(),
    });
  }
  return inbound.filter((m) => m.body.length > 0);
}

export type ReplyClassification = "positive" | "negative" | "question";

const classifyResponseSchema = z.object({
  classification: z.enum(["positive", "negative", "question"]),
  answerBody: z.string().trim().max(4000).optional(),
});

export function classifyReplyFallback(body: string): ReplyClassification {
  const text = body.toLowerCase();
  if (
    /\b(not interested|no openings|no longer|can't help|cannot help|couldn't help|position (is )?(closed|filled)|not hiring|no roles?)\b/.test(
      text,
    )
  ) {
    return "negative";
  }
  if (
    /\b(thanks|thank you|happy to|glad to|interested|schedule|intro|refer|forward|looks good|sounds good)\b/.test(
      text,
    ) &&
    !/\?/.test(text)
  ) {
    return "positive";
  }
  return "question";
}

export function buildFallbackAnswer(
  profile: IProfile,
  contactFirstName: string,
): string {
  const summarySentence = (profile.summary || "")
    .split(/(?<=[.!?])\s+/)[0]
    ?.trim();
  const skills = (profile.skills || [])
    .filter((s) => s.isHighlighted)
    .map((s) => s.name)
    .slice(0, 3);
  const evidence = [
    summarySentence,
    skills.length > 0 ? `Highlights: ${skills.join(", ")}.` : "",
  ]
    .filter(Boolean)
    .join(" ");
  return [
    `Hi ${contactFirstName}, thanks so much for getting back to me.`,
    evidence
      ? `${evidence} Happy to share anything else that would help - a resume, portfolio, or a short call, whatever is easiest.`
      : `Happy to share anything else that would help - a resume, portfolio, or a short call, whatever is easiest.`,
    `Thanks again,`,
  ].join("\n\n");
}

export async function classifyReply(
  inboundBody: string,
  context: { contactFirstName: string; companyName: string; jobTitle: string },
  profile: IProfile,
): Promise<{ classification: ReplyClassification; answerBody?: string }> {
  try {
    const systemPrompt =
      'Classify a referral reply email. Reply JSON only: {"classification": "positive"|"negative"|"question", "answerBody"?: string}. positive = willing/able to help or wants to move forward. negative = declines or no opening. question = asks for information. When classification is question, answerBody drafts a polite reply using ONLY candidate profile facts provided.';
    const userPrompt = [
      `Role: ${context.jobTitle} at ${context.companyName}; contact: ${context.contactFirstName}`,
      `Candidate profile summary: ${profile.summary || "(none)"}`,
      `Candidate highlights: ${
        (profile.skills || [])
          .filter((s) => s.isHighlighted)
          .map((s) => s.name)
          .join(", ") || "(none)"
      }`,
      `Reply:\n${inboundBody.slice(0, 3000)}`,
    ].join("\n");
    const result = await aiProviderManager.generateStructuredOutput<unknown>(
      userPrompt,
      systemPrompt,
      classifyResponseSchema.shape,
    );
    const parsed = classifyResponseSchema.parse(result);
    return {
      classification: parsed.classification,
      answerBody:
        parsed.classification === "question"
          ? parsed.answerBody ||
            buildFallbackAnswer(profile, context.contactFirstName)
          : undefined,
    };
  } catch {
    const classification = classifyReplyFallback(inboundBody);
    return {
      classification,
      answerBody:
        classification === "question"
          ? buildFallbackAnswer(profile, context.contactFirstName)
          : undefined,
    };
  }
}
