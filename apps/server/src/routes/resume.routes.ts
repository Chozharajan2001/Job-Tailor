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
const generateSchema = z.object({
  jobId: z.string().min(1, "jobId is required"),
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
  jobId: z.string().optional(),
});

const quickATSSchema = z.object({
  jobId: z.string().min(1, "jobId is required"),
});

// ─── Shared resume content schemas ─────────────────────────────
const skillSchema = z.object({
  name: z.string(),
  category: z.string(),
  yearsOfExperience: z.number(),
  proficiency: z.enum(["beginner", "intermediate", "advanced", "expert"]),
  isHighlighted: z.boolean().default(false),
});

const experienceSchema = z.object({
  company: z.string(),
  role: z.string(),
  startDate: z.string(),
  endDate: z.string().nullable().optional(),
  location: z.string().optional(),
  isCurrentRole: z.boolean().default(false),
  description: z.string().optional(),
  bullets: z
    .array(
      z.object({
        id: z.string(),
        text: z.string(),
        tags: z.array(z.string()).optional(),
        usedInResumes: z.number().optional(),
      }),
    )
    .optional(),
});

const projectSchema = z.object({
  name: z.string(),
  description: z.string(),
  techStack: z.array(z.string()).optional(),
  tags: z.array(z.string()).optional(),
  link: z.string().optional(),
  github: z.string().optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  highlights: z.array(z.string()).optional(),
});

const projectedScoreSchema = z.object({
  jobId: z.string().min(1, "jobId is required"),
  tailoredSummary: z.string().optional(),
  skills: z.array(skillSchema).optional(),
  experience: z.array(experienceSchema).optional(),
  projects: z.array(projectSchema).optional(),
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
    matchedSkills: z.array(z.any()),
    missingSkills: z.array(z.any()),
    weakSkills: z.array(z.any()),
    actionItems: z.array(z.string()),
  }),
  parsability: z
    .object({
      verified: z.boolean(),
      checkedAt: z.string().optional(),
      sectionsFound: z.array(z.string()).optional(),
      sectionsMissing: z.array(z.string()).optional(),
      skillsFound: z.number().optional(),
      skillsTotal: z.number().optional(),
      issues: z.array(z.string()).optional(),
    })
    .optional(),
});

const createProfileResumeSchema = z.object({
  versionLabel: z.string().min(1, "versionLabel is required"),
  templateId: z
    .enum(["classic", "modern", "minimal", "professional", "compact"])
    .optional(),
  tailoredSummary: z.string().optional(),
  skills: z.array(skillSchema).optional(),
  experience: z.array(experienceSchema).optional(),
  projects: z.array(projectSchema).optional(),
  sectionOrder: z.array(z.string()).optional(),
  atsScore: atsScoreSchema.optional(),
});

// Strict allowlist for resume updates — blocks mass assignment of
// ownership/control fields (userId, jobId, version, isProfileResume, pdfUrl, status)
const resumeUpdateFieldsSchema = z.object({
  versionLabel: z.string().min(1).optional(),
  templateId: z
    .enum(["classic", "modern", "minimal", "professional", "compact"])
    .optional(),
  tailoredSummary: z.string().optional(),
  skills: z.array(skillSchema).optional(),
  experience: z.array(experienceSchema).optional(),
  projects: z.array(projectSchema).optional(),
  sectionOrder: z.array(z.string()).optional(),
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
