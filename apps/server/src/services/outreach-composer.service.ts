import { z } from "zod";
import { aiProviderManager } from "./ai-provider/provider-manager.js";
import type { IJob } from "../models/Job.model.js";
import type { IProfile } from "../models/Profile.model.js";
import type { IReferralContact } from "../models/ReferralContact.model.js";

/**
 * Outreach composer (#15 JobPilot): a short referral-ask pitch from
 * the master profile + parsed JD through the AI provider manager,
 * truth-bounded like cover letters (#5) - only profile facts may be
 * claimed. Any provider failure or malformed output falls back to a
 * deterministic template built solely from profile evidence.
 * The composed pitch is stored as a DRAFT; the user approves before
 * anything is sent (enforced in referral-outreach.service.ts).
 */
export interface ComposedOutreach {
  subject: string;
  body: string;
  source: "ai" | "template";
}

const outreachResponseSchema = z.object({
  subject: z.string().trim().min(3).max(300),
  body: z.string().trim().min(40).max(6000),
});

function matchedSkills(profile: IProfile, job: IJob): string[] {
  const wanted = [
    ...(job.parsedJD?.requiredSkills || []),
    ...(job.parsedJD?.preferredSkills || []),
  ].map((s) => s.toLowerCase());
  const matched = (profile.skills || [])
    .filter((s) => {
      const name = s.name.toLowerCase();
      return wanted.some((w) => w.includes(name) || name.includes(w));
    })
    .map((s) => s.name);
  if (matched.length > 0) return matched.slice(0, 4);
  return (profile.skills || [])
    .filter((s) => s.isHighlighted)
    .map((s) => s.name)
    .slice(0, 4);
}

export function buildFallbackOutreach(
  profile: IProfile,
  job: IJob,
  contact: IReferralContact,
): ComposedOutreach {
  const firstName = contact.firstName?.trim() || "there";
  const skills = matchedSkills(profile, job);
  const skillClause =
    skills.length > 0
      ? ` My background is in ${skills.join(", ")}, which lines up closely with what this role needs.`
      : "";
  const subject = `Referral request: ${job.jobTitle} at ${job.companyName}`;
  const body = [
    `Hi ${firstName},`,
    ``,
    `I hope you're doing well. I'm applying for the ${job.jobTitle} role at ${job.companyName} and would love to be referred.${skillClause} I've attached my tailored resume for context.`,
    ``,
    `Would you be comfortable making an introduction? Happy to share anything else that would help. Thanks so much for considering it.`,
  ].join("\n");
  return { subject, body, source: "template" };
}

export function buildFallbackFollowUp(
  profile: IProfile,
  job: IJob,
  contact: IReferralContact,
): string {
  const firstName = contact.firstName?.trim() || "there";
  const skills = matchedSkills(profile, job);
  const skillClause =
    skills.length > 0 ? ` (background in ${skills.join(", ")})` : "";
  return [
    `Hi ${firstName}, just floating this to the top of your inbox.`,
    ``,
    `I'm still very interested in the ${job.jobTitle} role at ${job.companyName}${skillClause} and would be grateful for a referral if you're comfortable. No worries at all if the timing isn't right.`,
    ``,
    `Thanks again,`,
  ].join("\n");
}

export async function composeOutreach(
  profile: IProfile,
  job: IJob,
  contact: IReferralContact,
): Promise<ComposedOutreach> {
  try {
    const systemPrompt =
      'You write short, polite referral-request emails. Reply with JSON only: {"subject": string, "body": string}. The body is 2-4 short paragraphs, plain text. Use ONLY facts present in the candidate profile - never invent employers, titles, skills, or metrics. Ask whether the contact would be comfortable referring the candidate; mention the attached tailored resume. Natural, not saccharine.';
    const userPrompt = [
      `Candidate profile summary: ${profile.summary || "(none)"}`,
      `Candidate skills: ${(profile.skills || []).map((s) => s.name).join(", ") || "(none listed)"}`,
      `Candidate experience: ${(profile.experience || []).map((e) => `${e.role} at ${e.company}`).join("; ") || "(none)"}`,
      `Target role: ${job.jobTitle} at ${job.companyName}`,
      `Relevant JD skills: ${[...(job.parsedJD?.requiredSkills || []), ...(job.parsedJD?.preferredSkills || [])].join(", ") || "(unknown)"}`,
      `Contact: ${[contact.firstName, contact.lastName].filter(Boolean).join(" ")}, ${contact.title ?? ""} at ${contact.company ?? "their company"}`,
    ].join("\n");
    const result = await aiProviderManager.generateStructuredOutput<unknown>(
      userPrompt,
      systemPrompt,
      outreachResponseSchema.shape,
    );
    const parsed = outreachResponseSchema.parse(result);
    if (!parsed.body || !parsed.subject) {
      return buildFallbackOutreach(profile, job, contact);
    }
    return { subject: parsed.subject, body: parsed.body, source: "ai" };
  } catch {
    return buildFallbackOutreach(profile, job, contact);
  }
}

export async function composeFollowUp(
  profile: IProfile,
  job: IJob,
  contact: IReferralContact,
): Promise<string> {
  try {
    const systemPrompt =
      'You write one short polite follow-up email (3-5 sentences, plain text, JSON only: {"body": string}) nudging a referral contact about a previous request. Use ONLY profile facts. Gracious exit included.';
    const userPrompt = [
      `Candidate profile summary: ${profile.summary || "(none)"}`,
      `Candidate skills: ${(profile.skills || []).map((s) => s.name).join(", ") || "(none listed)"}`,
      `Target role: ${job.jobTitle} at ${job.companyName}`,
      `Contact: ${contact.firstName}`,
    ].join("\n");
    const schema = z.object({ body: z.string().trim().min(30).max(3000) });
    const result = await aiProviderManager.generateStructuredOutput<unknown>(
      userPrompt,
      systemPrompt,
      schema.shape,
    );
    const parsed = schema.parse(result);
    return parsed.body || buildFallbackFollowUp(profile, job, contact);
  } catch {
    return buildFallbackFollowUp(profile, job, contact);
  }
}
