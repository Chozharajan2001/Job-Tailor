import { Request, Response } from "express";
import { z } from "zod";
import { User } from "../models/User.model.js";
import { Profile, type IProfile } from "../models/Profile.model.js";
import { Job } from "../models/Job.model.js";
import { Resume } from "../models/Resume.model.js";
import { tailorResume } from "../services/resume-tailor.service.js";
import { parseJD } from "../services/jd-parser.service.js";
import { generateResumePdfBuffer } from "../services/pdf-generator.service.js";
import {
  assertNotSensitive,
  createAnswer,
  entryToClient,
  matchAnswer,
  SensitiveAnswerError,
  InvalidAnswerInputError,
} from "../services/answer-vault.service.js";
import { aiProviderManager } from "../services/ai-provider/provider-manager.js";
import { auditLogger } from "../services/audit-logger.service.js";
import type { IUser } from "../models/User.model.js";

/**
 * Extension copilot API (#14) - API-key authenticated (background
 * worker only; content scripts never hold the key). Every handler
 * reuses the same services as the JWT web paths: vault matching and
 * denylist writes (#19), the tailor engine (#8), JD parsing (#1),
 * and PDF rendering (#4) - the extension adds no parallel logic.
 * Responses are Zod-validated at the route layer; AI output is
 * schema-parsed before use, with a deterministic template fallback.
 */

const MAX_PDF_BYTES = 10 * 1024 * 1024;

export interface AutofillProfile {
  firstName: string;
  lastName: string;
  fullName: string;
  email: string;
  /** Explicit nulls (never invented): the profile stores no phone/location. */
  phone: null;
  location: null;
  headline: string | null;
  dateOfBirth: string | null;
  linkedinUrl: string | null;
  githubUrl: string | null;
  portfolioUrl: string | null;
  websiteUrl: string | null;
  summary: string;
  skills: string[];
}

/** Flatten User + master Profile into the copilot's field payload. */
export function flattenAutofillProfile(
  user: Pick<IUser, "firstName" | "lastName" | "email">,
  profile: Pick<
    IProfile,
    "summary" | "skills" | "experience" | "links" | "dateOfBirth"
  > | null,
): AutofillProfile {
  const currentExperience = (profile?.experience ?? []).find(
    (e) => e.isCurrentRole,
  );
  const headline = currentExperience
    ? `${currentExperience.role} at ${currentExperience.company}`
    : null;
  return {
    firstName: user.firstName ?? "",
    lastName: user.lastName ?? "",
    fullName: [user.firstName, user.lastName].filter(Boolean).join(" ").trim(),
    email: user.email ?? "",
    phone: null,
    location: null,
    headline,
    dateOfBirth: profile?.dateOfBirth ?? null,
    linkedinUrl: profile?.links?.linkedin ?? null,
    githubUrl: profile?.links?.github ?? null,
    portfolioUrl: profile?.links?.portfolio ?? null,
    websiteUrl: profile?.links?.website ?? null,
    summary: profile?.summary ?? "",
    skills: (profile?.skills ?? []).map((s) => s.name),
  };
}

/** GET /api/v1/extension/autofill-profile */
export async function getAutofillProfile(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = req.user!.userId;
  const user = await User.findById(userId).lean().exec();
  if (!user) {
    res.status(404).json({
      success: false,
      error: { code: "USER_NOT_FOUND", message: "User not found." },
    });
    return;
  }
  const profile = await Profile.findOne({ userId }).lean().exec();
  res.json({
    success: true,
    data: flattenAutofillProfile(user, profile as IProfile | null),
  });
}

export const answerMatchSchema = z.object({
  question: z.string().min(1).max(500),
  company: z.string().max(200).optional(),
  jobId: z.string().max(100).optional(),
});

/** POST /api/v1/extension/answer-match - vault reuse with provenance. */
export async function answerMatch(req: Request, res: Response): Promise<void> {
  const result = await matchAnswer(req.user!.userId, req.body);
  res.json({
    success: true,
    data: result
      ? { match: entryToClient(result.entry), score: result.score }
      : { match: null },
  });
}

const aiAnswerResponseSchema = z.object({
  answer: z.string().trim().min(10).max(4000),
});

function fallbackAnswer(profile: IProfile | null, question: string): string {
  const summarySentence = (profile?.summary || "")
    .split(/(?<=[.!?])\s+/)[0]
    ?.trim();
  const skills = (profile?.skills || [])
    .filter((s) => s.isHighlighted)
    .map((s) => s.name)
    .slice(0, 3);
  const evidence = [
    summarySentence,
    skills.length > 0 ? `Key skills: ${skills.join(", ")}.` : "",
  ]
    .filter(Boolean)
    .join(" ");
  void question;
  return evidence
    ? `${evidence} Happy to expand on any of this in the interview process.`
    : "Happy to discuss my background and fit for this role in more detail.";
}

export const aiAnswerSchema = z.object({
  question: z.string().min(1).max(500),
  jobId: z.string().max(100).optional(),
  company: z.string().max(200).optional(),
});

/**
 * POST /api/v1/extension/ai-answer
 * Vault hit first (provenance returned); otherwise an AI answer
 * grounded in profile + the job's parsed JD, truth-bounded, with a
 * deterministic template fallback. Never invents facts.
 */
export async function aiAnswer(req: Request, res: Response): Promise<void> {
  const userId = req.user!.userId;
  const { question, jobId, company } = req.body as z.infer<
    typeof aiAnswerSchema
  >;

  // Denylist-class questions (salary, DOB, gov IDs...) are never
  // answered by the copilot - same hard line as the vault (#19).
  try {
    assertNotSensitive(question, "");
  } catch (err) {
    if (err instanceof SensitiveAnswerError) {
      res.status(400).json({
        success: false,
        error: { code: err.code, message: err.message },
      });
      return;
    }
    throw err;
  }

  const vault = await matchAnswer(userId, { question, jobId, company });
  if (vault) {
    res.json({
      success: true,
      data: {
        answer: vault.entry.answer,
        source: "vault",
        provenance: entryToClient(vault.entry),
        score: vault.score,
      },
    });
    return;
  }

  const profile = await Profile.findOne({ userId }).lean().exec();
  const job = jobId
    ? await Job.findOne({ _id: jobId, userId }).lean().exec()
    : null;

  try {
    const systemPrompt =
      'You draft a short truthful first-person answer to a job-application question (2-4 sentences, plain text). Reply JSON only: {"answer": string}. Use ONLY facts in the provided profile and job description - never invent employers, dates, skills, salary figures, or credentials. If the profile lacks the fact, answer generically without specifics.';
    const userPrompt = [
      `Question: ${question}`,
      `Job: ${job ? `${job.jobTitle} at ${job.companyName}` : "(unknown role)"}`,
      `JD summary: ${job?.parsedJD?.summary ?? job?.jdRawText?.slice(0, 800) ?? "(none)"}`,
      `Profile summary: ${(profile?.summary as string) || "(none)"}`,
      `Profile skills: ${((profile?.skills as IProfile["skills"]) || []).map((s) => s.name).join(", ") || "(none)"}`,
      `Profile experience: ${((profile?.experience as IProfile["experience"]) || []).map((e) => `${e.role} at ${e.company}`).join("; ") || "(none)"}`,
    ].join("\n");
    const result = await aiProviderManager.generateStructuredOutput<unknown>(
      userPrompt,
      systemPrompt,
      aiAnswerResponseSchema.shape,
    );
    const parsed = aiAnswerResponseSchema.parse(result);
    res.json({
      success: true,
      data: { answer: parsed.answer, source: "ai", provenance: null },
    });
    return;
  } catch {
    res.json({
      success: true,
      data: {
        answer: fallbackAnswer(profile as IProfile | null, question),
        source: "template",
        provenance: null,
      },
    });
  }
}

export const tailoredResumeSchema = z.object({
  jobId: z.string().min(1),
});

/**
 * POST /api/v1/extension/tailored-resume { jobId }
 * Returns the job's tailored resume as base64 PDF. Generates one
 * through the shared tailor path when none exists yet (parsing the
 * JD first if needed). 404 when the job is unknown, 409 when the JD
 * cannot be parsed into a tailorable form.
 */
export async function tailoredResume(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = req.user!.userId;
  const { jobId } = req.body as z.infer<typeof tailoredResumeSchema>;

  const job = await Job.findOne({ _id: jobId, userId }).exec();
  if (!job) {
    res.status(404).json({
      success: false,
      error: { code: "JOB_NOT_FOUND", message: "Job not found." },
    });
    return;
  }

  let resume = await Resume.findOne({ userId, jobId: job._id })
    .sort({ version: -1 })
    .exec();

  if (!resume) {
    const profile = await Profile.findOne({ userId }).exec();
    if (!profile) {
      res.status(404).json({
        success: false,
        error: {
          code: "PROFILE_NOT_FOUND",
          message: "Master profile not found. Build your profile first.",
        },
      });
      return;
    }
    if (!job.parsedJD) {
      if (!job.jdRawText?.trim()) {
        res.status(409).json({
          success: false,
          error: {
            code: "JD_NOT_PARSED",
            message: "This job has no JD text to tailor from yet.",
          },
        });
        return;
      }
      try {
        job.parsedJD = await parseJD(job.jdRawText);
        await job.save();
      } catch {
        res.status(409).json({
          success: false,
          error: {
            code: "JD_NOT_PARSED",
            message: "Could not parse this job's JD for tailoring.",
          },
        });
        return;
      }
    }
    const tailored = await tailorResume(profile, job.parsedJD);
    const latest = await Resume.findOne({ userId, jobId: job._id })
      .sort({ version: -1 })
      .select("version")
      .lean()
      .exec();
    let nextVersion = (latest?.version ?? 0) + 1;
    // AUD-32: same retry as the web generate path (resume.controller) --
    // a parallel copilot/web generate can take nextVersion via the unique
    // {userId, jobId, version} index (E11000), so re-read the max and try
    // the next number (max 4 attempts). The tailor engine runs once.
    for (let attempt = 1; attempt <= 4; attempt += 1) {
      try {
        resume = await Resume.create({
          userId,
          jobId: job._id,
          version: nextVersion,
          versionLabel: `${job.companyName}_${job.jobTitle.replace(/\s+/g, "_")}_v${nextVersion}`,
          tailoredSummary: tailored.tailoredSummary,
          skills: tailored.skills,
          experience: tailored.experience,
          projects: tailored.projects || [],
          sectionOrder: tailored.sectionOrder,
          atsScore: tailored.atsScore,
          status: "generated",
        });
        break;
      } catch (createErr) {
        if ((createErr as { code?: number })?.code === 11000 && attempt < 4) {
          const fresh = await Resume.findOne({ userId, jobId: job._id })
            .sort({ version: -1 })
            .select("version")
            .lean()
            .exec();
          nextVersion = (fresh?.version ?? nextVersion) + 1;
          continue;
        }
        throw createErr;
      }
    }
  }

  if (!resume) {
    // Unreachable: the loop above either assigns resume and breaks, or
    // throws the create error (including a final-attempt E11000).
    throw new Error("tailoredResume: no resume produced");
  }
  const buffer = await generateResumePdfBuffer(resume);
  if (buffer.length > MAX_PDF_BYTES) {
    res.status(413).json({
      success: false,
      error: {
        code: "RESUME_TOO_LARGE",
        message: "Tailored resume PDF exceeds the copilot size limit.",
      },
    });
    return;
  }
  res.json({
    success: true,
    data: {
      filename: `${(resume.versionLabel || "resume").replace(/[^\w-]+/g, "_")}.pdf`,
      contentBase64: buffer.toString("base64"),
      resumeId: String(resume._id),
    },
  });
}

export const createVaultAnswerSchema = z.object({
  question: z.string().min(1).max(500),
  answer: z.string().min(1).max(4000),
  scope: z.enum(["global", "company", "job"]).optional(),
  scopeId: z.string().max(200).optional(),
  source: z.enum(["user-typed", "correction", "ai-suggested"]).optional(),
});

/** POST /api/v1/extension/answers - learn-on-correction write (denylist enforced). */
export async function createVaultAnswer(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const entry = await createAnswer(req.user!.userId, {
      ...req.body,
      source: req.body.source ?? "correction",
    });
    res.status(201).json({ success: true, data: entryToClient(entry) });
  } catch (err) {
    if (
      err instanceof SensitiveAnswerError ||
      err instanceof InvalidAnswerInputError
    ) {
      res.status(400).json({
        success: false,
        error: { code: err.code, message: err.message },
      });
      return;
    }
    throw err;
  }
}

export const auditEventSchema = z.object({
  event: z.enum([
    "fill_started",
    "fill_completed",
    "stopped_before_submit",
    "resume_attached",
    "next_click",
    "answer_used",
    "answer_learned",
    "queue_started",
    "queue_job_done",
    "queue_job_failed",
    "capture_saved",
  ]),
  jobId: z.string().max(100).optional(),
  platform: z.string().max(60).optional(),
  details: z.record(z.string(), z.unknown()).optional(),
});

/**
 * Keys a client must never set at the top level of an audit record
 * (AUD-11): they are either server-derived below or would let the
 * caller forge attribution (another userId/jobId/platform).
 */
const AUDIT_RESERVED_DETAIL_KEYS = new Set([
  "userId",
  "jobId",
  "platform",
  "event",
  "ip",
  "userAgent",
]);

/**
 * Namespace user-supplied audit details under `details:{...}` with
 * reserved keys stripped, so extension payloads can never override
 * the server-derived fields of the stored record.
 */
export function sanitizeCopilotAuditDetails(
  details: Record<string, unknown> | undefined,
): Record<string, unknown> {
  if (!details) return {};
  return Object.fromEntries(
    Object.entries(details).filter(
      ([key]) => !AUDIT_RESERVED_DETAIL_KEYS.has(key),
    ),
  );
}

/** POST /api/v1/extension/audit - copilot session events -> audit trail. */
export async function copilotAudit(req: Request, res: Response): Promise<void> {
  const { event, jobId, platform, details } = req.body as z.infer<
    typeof auditEventSchema
  >;
  // User data first (namespaced + stripped); every server-derived
  // field is set AFTER it so it always wins. ip/userAgent come from
  // the request Express saw, never from the payload.
  auditLogger.log("EXTENSION_COPILOT_EVENT", true, {
    details: sanitizeCopilotAuditDetails(details),
    ip: req.ip ?? "unknown",
    userAgent: req.get("user-agent") ?? "unknown",
    userId: req.user!.userId,
    copilotEvent: event,
    jobId: jobId ?? null,
    platform: platform ?? null,
  });
  res.json({ success: true, data: { recorded: true } });
}
