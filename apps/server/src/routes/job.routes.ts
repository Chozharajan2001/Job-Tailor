import { Router } from "express";
import { z } from "zod";
import { authenticate } from "../middleware/auth.middleware.js";
import {
  createJob,
  listJobs,
  getJob,
  updateJob,
  deleteJob,
  parseJobJD,
  attachResumeToJob,
} from "../controllers/job.controller.js";
import {
  validateBody,
  validateQuery,
  validateParams,
} from "../middleware/validation.js";

const router = Router();
router.use(authenticate);

// ─── Validation Schemas ────────────────────────────────────────
// AUD-38: generous input bounds. A real JD is a few KB to a few tens of
// KB of text and the upload ceiling elsewhere is 10MB (multer in
// resume.controller.ts), so 200k chars (~40k words) is far above any
// legitimate posting while still rejecting multi-MB prompt/storage abuse.
const JD_MAX_CHARS = 200_000;
const SHORT_TEXT_MAX = 200;

const jobCreateSchema = z.object({
  companyName: z
    .string()
    .min(1, "Company name is required")
    .max(SHORT_TEXT_MAX),
  jobTitle: z.string().min(1, "Job title is required").max(SHORT_TEXT_MAX),
  // Optional link: an empty string from the client means "not provided"
  jobLink: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z.string().url().optional(),
  ),
  location: z.string().max(SHORT_TEXT_MAX).optional().default("remote"),
  workType: z.enum(["remote", "hybrid", "onsite"]).default("remote"),
  employmentType: z
    .enum(["full-time", "part-time", "contract", "internship"])
    .default("full-time"),
  salaryRange: z
    .object({
      min: z.number(),
      max: z.number(),
      currency: z.string().max(8),
    })
    .optional(),
  postedDate: z.string().datetime().optional(),
  jdRawText: z
    .string()
    .min(10, "JD text must be at least 10 characters")
    .max(JD_MAX_CHARS),
  attachedResumeId: z.string().max(100).optional(),
});

export const jobUpdateSchema = z
  .object({
    companyName: z.string().trim().min(1).max(SHORT_TEXT_MAX).optional(),
    jobTitle: z.string().trim().min(1).max(SHORT_TEXT_MAX).optional(),
    jobLink: z.preprocess(
      (v) => (v === "" ? undefined : v),
      z.string().url().optional(),
    ),
    location: z.string().max(SHORT_TEXT_MAX).optional(),
    workType: z.enum(["remote", "hybrid", "onsite"]).optional(),
    employmentType: z
      .enum(["full-time", "part-time", "contract", "internship"])
      .optional(),
    salaryRange: z
      .object({
        min: z.number().nonnegative(),
        max: z.number().nonnegative(),
        currency: z.string().trim().min(1).max(8),
      })
      .refine((s) => s.min <= s.max, {
        message: "salaryRange.min must be <= max",
      })
      .optional(),
    jdRawText: z.string().min(10).max(JD_MAX_CHARS).optional(),
    status: z
      .enum([
        "saved",
        "applied",
        "screening",
        "interview",
        "offer",
        "rejected",
        "withdrawn",
      ])
      .optional(),
  })
  .strict();

const idParamSchema = z.object({ id: z.string() });

const jobListQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z
    .enum([
      "saved",
      "applied",
      "screening",
      "interview",
      "offer",
      "rejected",
      "withdrawn",
    ])
    .optional(),
  search: z.string().trim().max(SHORT_TEXT_MAX).optional(),
  sortBy: z.enum(["date", "company"]).default("date"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});

const attachResumeSchema = z.object({
  resumeId: z.string().min(1, "resumeId is required").max(100),
});

// ─── Routes ────────────────────────────────────────────────────
router.post("/", validateBody(jobCreateSchema), createJob);
router.get("/", validateQuery(jobListQuery), listJobs);
router.get("/:id", validateParams(idParamSchema), getJob);
router.put(
  "/:id",
  validateParams(idParamSchema),
  validateBody(jobUpdateSchema),
  updateJob,
);
router.delete("/:id", validateParams(idParamSchema), deleteJob);
router.post("/:id/parse", validateParams(idParamSchema), parseJobJD);
router.patch(
  "/:id/attach-resume",
  validateParams(idParamSchema),
  validateBody(attachResumeSchema),
  attachResumeToJob,
);

export default router;
