/**
 * Cover Letter Generator (#5).
 *
 * Generates a per-application cover letter from the master profile +
 * parsed JD through the AI provider manager (fallback chain), under the
 * same truth-bounded rule as resume summary rewriting: only facts that
 * exist in the profile may be claimed. Any provider failure, malformed
 * output, or implausibly short letter falls back to a deterministic
 * template built solely from profile evidence - never fabricated text.
 */
import { z } from "zod";
import { aiProviderManager } from "./ai-provider/provider-manager.js";
import type { IParsedJD } from "../models/Job.model.js";
import type { IProfile } from "../models/Profile.model.js";

export interface CoverLetterMeta {
  companyName: string;
  jobTitle: string;
  candidateName?: string;
}

const coverLetterResponseSchema = z.object({
  letter: z.string().trim().min(80).max(6000),
});

function bulletText(bullet: unknown): string {
  if (typeof bullet === "string") return bullet;
  if (bullet && typeof bullet === "object" && "text" in bullet) {
    return String((bullet as { text?: unknown }).text ?? "");
  }
  return "";
}

function matchedSkillNames(profile: IProfile, jd: IParsedJD): string[] {
  const wanted = [
    ...(jd.requiredSkills || []),
    ...(jd.preferredSkills || []),
  ].map((s) => s.toLowerCase());
  const matched = (profile.skills || [])
    .filter((s) => {
      const name = s.name.toLowerCase();
      return wanted.some((w) => w.includes(name) || name.includes(w));
    })
    .map((s) => s.name);
  if (matched.length > 0) return matched;
  return (profile.skills || [])
    .filter((s) => s.isHighlighted)
    .map((s) => s.name)
    .slice(0, 5);
}

export function buildFallbackCoverLetter(
  profile: IProfile,
  jd: IParsedJD,
  meta: CoverLetterMeta,
): string {
  const company = meta.companyName?.trim();
  const title = meta.jobTitle?.trim();
  const skills = matchedSkillNames(profile, jd);
  const experienceLines = (profile.experience || [])
    .slice(0, 2)
    .map((e) => `${e.role} at ${e.company}`)
    .filter((line) => line.trim() !== "at");
  const projectNames = (profile.projects || [])
    .slice(0, 2)
    .map((p) => p.name)
    .filter(Boolean);

  const paragraphs: string[] = [
    company ? `Dear Hiring Team at ${company},` : "Dear Hiring Team,",
  ];
  paragraphs.push(
    title
      ? `I am writing to apply for the ${title} position${company ? ` at ${company}` : ""}.`
      : `I am writing to apply for this position${company ? ` at ${company}` : ""}.`,
  );
  if (skills.length > 0) {
    paragraphs.push(
      `My background includes ${skills.join(", ")}, and I have focused on applying these skills to the kind of work this role requires.`,
    );
  }
  if (experienceLines.length > 0) {
    paragraphs.push(
      `Most recently, I have worked as ${experienceLines.join(", and previously as ")}.`,
    );
  }
  if (projectNames.length > 0) {
    paragraphs.push(
      `Relevant work includes ${projectNames.join(" and ")}, which strengthened my ability to deliver practical, well-scoped results.`,
    );
  }
  paragraphs.push(
    "I would welcome the opportunity to discuss how my experience could support your team. Thank you for your consideration.",
  );
  paragraphs.push(
    meta.candidateName?.trim()
      ? `Sincerely,\n${meta.candidateName.trim()}`
      : "Sincerely,",
  );
  return paragraphs.join("\n\n");
}

function buildPrompt(profile: IProfile, jd: IParsedJD, meta: CoverLetterMeta) {
  const evidence = {
    candidate: {
      summary: profile.summary || "",
      skills: (profile.skills || []).slice(0, 30).map((s) => s.name),
    },
    experience: (profile.experience || []).slice(0, 6).map((e) => ({
      role: e.role,
      company: e.company,
      period: `${e.startDate || ""} - ${e.endDate || "Present"}`,
      bullets: (e.bullets || []).slice(0, 4).map(bulletText),
    })),
    projects: (profile.projects || [])
      .slice(0, 4)
      .map((p) => ({ name: p.name, description: p.description })),
    target: {
      company: meta.companyName,
      title: meta.jobTitle,
      summary: jd.summary,
      requiredSkills: jd.requiredSkills || [],
      preferredSkills: jd.preferredSkills || [],
      responsibilities: (jd.responsibilities || []).slice(0, 6),
      qualifications: (jd.qualifications || []).slice(0, 6),
      tone: jd.tone,
    },
  };
  const prompt = `CANDIDATE PROFILE:\n${JSON.stringify(evidence.candidate)}\n\nEXPERIENCE:\n${JSON.stringify(evidence.experience)}\n\nPROJECTS:\n${JSON.stringify(evidence.projects)}\n\nTARGET ROLE:\n${JSON.stringify(evidence.target)}`;
  const systemPrompt = `You are an expert cover letter writer. Write a cover letter for the target role using ONLY the candidate evidence provided.

Rules:
- 220-320 words, 3-4 short paragraphs separated by blank lines
- Match the tone of the target role (${jd.tone})
- Naturally reference the company and role by name
- Highlight only skills, experience, and projects that appear in the evidence
- Do NOT fabricate skills, experience, employers, tenure, metrics, or achievements
- Do NOT invent a candidate name, address, phone, email, or date
- No markdown, no bullet lists, no bracketed placeholders
- Respond with JSON only: {"letter": "the full cover letter text"}`;
  return { prompt, systemPrompt };
}

export async function generateCoverLetter(
  profile: IProfile,
  jd: IParsedJD,
  meta: CoverLetterMeta,
): Promise<string> {
  const { prompt, systemPrompt } = buildPrompt(profile, jd, meta);
  try {
    const result = await aiProviderManager.generateStructuredOutput<{
      letter: string;
    }>(prompt, systemPrompt, undefined, { temperature: 0.5, maxTokens: 800 });
    const parsed = coverLetterResponseSchema.safeParse(result);
    if (parsed.success && parsed.data.letter.trim().length >= 80) {
      return parsed.data.letter.trim();
    }
    return buildFallbackCoverLetter(profile, jd, meta);
  } catch {
    return buildFallbackCoverLetter(profile, jd, meta);
  }
}
