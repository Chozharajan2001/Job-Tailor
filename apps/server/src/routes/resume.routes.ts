import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { authenticate } from "../middleware/auth.middleware.js";
import {
  generateResume,
  listResumes,
  getResume,
  updateResume,
  downloadPDF,
  uploadResumePDF,
  getReusableResume,
  quickATSCheck,
  createProfileResume,
  updateProfileResume,
  getProfileResume,
  upload,
  uploadResumeDocx,
  docxUpload,
} from "../controllers/resume.controller.js";
import { rescoreResume } from "../controllers/resume-rescore.controller.js";
import { parsabilityCheck } from "../controllers/resume-parsability.controller.js";
import { projectedScore } from "../controllers/resume-projected.controller.js";
import { downloadDocx } from "../controllers/resume-docx.controller.js";
import {
  validateBody,
  validateParams,
  validateQuery,
} from "../middleware/validation.js";

const router = Router();
router.use(authenticate);

// ─── Validation Schemas ────────────────────────────────────────
// AUD-38: generous bounds on resume content, shared by the create,
// update and projected-score schemas below. Sizes are far above any
// legitimate resume (a 10-year career rarely exceeds ~50 skills,
// ~10 roles, ~20 projects and a few KB of prose per field; the upload
// ceiling elsewhere is 10MB) while rejecting multi-MB prompt/storage
// abuse. yearsOfExperience caps mirror profile.routes.ts.
const SHORT_TEXT_MAX = 200;
const LONG_TEXT_MAX = 10_000;
const ID_MAX = 100;

const generateSchema = z.object({
  jobId: z.string().min(1, "jobId is required").max(ID_MAX),
  templateId: z
    .enum(["classic", "modern", "minimal", "professional", "compact"])
    .optional(),
  options: z
    .object({
      rewriteSummary: z.boolean().default(true),
      reorderSections: z.boolean().default(true),
      maxBulletsPerRole: z.coerce.number().int().min(2).max(8).default(4),
      maxProjects: z.coerce.number().int().min(1).max(6).default(3),
    })
    .optional(),
});

const idParamSchema = z.object({ id: z.string() });
const listQuery = z.object({
  jobId: z.string().max(ID_MAX).optional(),
});

const quickATSSchema = z.object({
  jobId: z.string().min(1, "jobId is required").max(ID_MAX),
});

// ─── Shared resume content schemas ─────────────────────────────
const skillSchema = z.object({
  name: z.string().max(SHORT_TEXT_MAX),
  category: z.string().max(SHORT_TEXT_MAX),
  yearsOfExperience: z.number().min(0).max(50),
  proficiency: z.enum(["beginner", "intermediate", "advanced", "expert"]),
  isHighlighted: z.boolean().default(false),
});

const experienceSchema = z.object({
  company: z.string().max(SHORT_TEXT_MAX),
  role: z.string().max(SHORT_TEXT_MAX),
  startDate: z.string().max(100),
  endDate: z.string().max(100).nullable().optional(),
  location: z.string().max(SHORT_TEXT_MAX).optional(),
  isCurrentRole: z.boolean().default(false),
  description: z.string().max(LONG_TEXT_MAX).optional(),
  bullets: z
    .array(
      z.object({
        id: z.string().max(ID_MAX),
        text: z.string().max(2_000),
        tags: z.array(z.string().max(100)).max(50).optional(),
        usedInResumes: z.number().optional(),
      }),
    )
    .max(100)
    .optional(),
});

const projectSchema = z.object({
  name: z.string().max(SHORT_TEXT_MAX),
  description: z.string().max(LONG_TEXT_MAX),
  techStack: z.array(z.string().max(SHORT_TEXT_MAX)).max(100).optional(),
  tags: z.array(z.string().max(100)).max(100).optional(),
  link: z.string().max(2_000).optional(),
  github: z.string().max(2_000).optional(),
  startDate: z.string().max(100).optional(),
  endDate: z.string().max(100).optional(),
  highlights: z.array(z.string().max(2_000)).max(100).optional(),
});

const projectedScoreSchema = z.object({
  jobId: z.string().min(1, "jobId is required").max(ID_MAX),
  tailoredSummary: z.string().max(LONG_TEXT_MAX).optional(),
  skills: z.array(skillSchema).max(200).optional(),
  experience: z.array(experienceSchema).max(100).optional(),
  projects: z.array(projectSchema).max(100).optional(),
});

// Preview scoring calls the semantic phase; bound it like feedback writes.
export const projectedRateLimiter = rateLimit({
  windowMs: 60_000,
  max: 60,
  message: {
    success: false,
    error: {
      code: "RATE_LIMITED",
      message: "Too many projected-score requests, please slow down.",
    },
  },
  standardHeaders: true,
  legacyHeaders: false,
});

const atsScoreSchema = z.object({
  overallScore: z.number(),
  keywordMatchScore: z.number(),
  semanticMatchScore: z.number(),
  sectionCompletenessScore: z.number(),
  formatScore: z.number(),
  breakdown: z.object({
    matchedSkills: z.array(z.any()).max(500),
    missingSkills: z.array(z.any()).max(500),
    weakSkills: z.array(z.any()).max(500),
    actionItems: z.array(z.string().max(2_000)).max(500),
  }),
  parsability: z
    .object({
      verified: z.boolean(),
      checkedAt: z.string().optional(),
      sectionsFound: z
        .array(z.string().max(SHORT_TEXT_MAX))
        .max(100)
        .optional(),
      sectionsMissing: z
        .array(z.string().max(SHORT_TEXT_MAX))
        .max(100)
        .optional(),
      skillsFound: z.number().optional(),
      skillsTotal: z.number().optional(),
      issues: z.array(z.string().max(1_000)).max(100).optional(),
    })
    .optional(),
});

const createProfileResumeSchema = z.object({
  versionLabel: z
    .string()
    .min(1, "versionLabel is required")
    .max(SHORT_TEXT_MAX),
  templateId: z
    .enum(["classic", "modern", "minimal", "professional", "compact"])
    .optional(),
  tailoredSummary: z.string().max(LONG_TEXT_MAX).optional(),
  skills: z.array(skillSchema).max(200).optional(),
  experience: z.array(experienceSchema).max(100).optional(),
  projects: z.array(projectSchema).max(100).optional(),
  sectionOrder: z.array(z.string().max(100)).max(50).optional(),
  atsScore: atsScoreSchema.optional(),
});

// Strict allowlist for resume updates — blocks mass assignment of
// ownership/control fields (userId, jobId, version, isProfileResume, pdfUrl, status)
const resumeUpdateFieldsSchema = z.object({
  versionLabel: z.string().min(1).max(SHORT_TEXT_MAX).optional(),
  templateId: z
    .enum(["classic", "modern", "minimal", "professional", "compact"])
    .optional(),
  tailoredSummary: z.string().max(LONG_TEXT_MAX).optional(),
  skills: z.array(skillSchema).max(200).optional(),
  experience: z.array(experienceSchema).max(100).optional(),
  projects: z.array(projectSchema).max(100).optional(),
  sectionOrder: z.array(z.string().max(100)).max(50).optional(),
  atsScore: atsScoreSchema.optional(),
});

const updateProfileResumeSchema = resumeUpdateFieldsSchema;

// ─── Routes ────────────────────────────────────────────────────
router.post("/generate", validateBody(generateSchema), generateResume);
router.get("/", validateQuery(listQuery), listResumes);

// Profile-based resume endpoints (must come before /:id)
router.post(
  "/profile",
  validateBody(createProfileResumeSchema),
  createProfileResume,
);
router.get("/profile", getProfileResume);
router.put(
  "/profile",
  validateBody(updateProfileResumeSchema),
  updateProfileResume,
);

// Static GET paths MUST be registered before the /:id wildcard route,
// otherwise they are swallowed by /:id (e.g. GET /reuse matched as id="reuse")
router.get("/reuse", getReusableResume);

router.get("/:id", validateParams(idParamSchema), getResume);
router.put(
  "/:id",
  validateParams(idParamSchema),
  validateBody(resumeUpdateFieldsSchema),
  updateResume,
);

// PDF endpoints
router.post("/:id/pdf", validateParams(idParamSchema), downloadPDF);
router.post("/:id/docx", validateParams(idParamSchema), downloadDocx);
router.post("/upload", upload.single("resume"), uploadResumePDF);
router.post("/upload-docx", docxUpload.single("resume"), uploadResumeDocx);

// Re-score with the current engine — compares against the stored score,
// never overwrites (registered after static paths, alongside /:id/pdf)
router.post("/:id/rescore", validateParams(idParamSchema), rescoreResume);

// Parsability check (#9) - generates + re-parses the PDF, stores the result
router.post(
  "/:id/parsability-check",
  validateParams(idParamSchema),
  parsabilityCheck,
);

// Quick ATS Check endpoint
router.post("/quick-ats-check", validateBody(quickATSSchema), quickATSCheck);

// Projected (preview) score for review UX (#18) - dry-run, never persists
router.post(
  "/projected-score",
  projectedRateLimiter,
  validateBody(projectedScoreSchema),
  projectedScore,
);

export default router;
