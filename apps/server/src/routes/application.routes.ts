import { Router } from "express";
import { z } from "zod";
import { authenticate } from "../middleware/auth.middleware.js";
import {
  createApplication,
  listApplications,
  getApplication,
  updateStatus,
  addNote,
  addReminder,
  deleteApplication,
  recordOutcome,
  completeReminder,
  generateCoverLetterForApplication,
  updateCoverLetter,
  downloadCoverLetterPDF,
} from "../controllers/application.controller.js";
import {
  validateBody,
  validateParams,
  validateQuery,
} from "../middleware/validation.js";

const router = Router();
router.use(authenticate);

// ─── Validation Schemas ────────────────────────────────────────
const idParamSchema = z.object({ id: z.string() });
const idRidParamSchema = z.object({ id: z.string(), rid: z.string() });

const createApplicationSchema = z.object({
  jobId: z.string().min(1, "jobId is required"),
  resumeId: z.string().optional(),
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
    .default("applied"),
  appliedDate: z.string().datetime().optional(),
});

const statusUpdateSchema = z.object({
  status: z.enum([
    "saved",
    "applied",
    "screening",
    "interview",
    "offer",
    "rejected",
    "withdrawn",
  ]),
  note: z.string().optional(),
});

const noteSchema = z.object({
  content: z.string().min(1, "Note content cannot be empty"),
});

const reminderSchema = z.object({
  message: z.string().min(1, "Reminder message is required"),
  dueDate: z.string().datetime("Invalid date format"),
});

const outcomeSchema = z
  .object({
    callbackReceived: z.boolean().optional(),
    rejectedReason: z.string().optional(),
    offerAmount: z.string().optional(),
  })
  .refine(
    (d) =>
      d.callbackReceived !== undefined ||
      d.rejectedReason !== undefined ||
      d.offerAmount !== undefined,
    { message: "At least one outcome field is required." },
  );

const coverLetterUpdateSchema = z.object({
  coverLetter: z
    .string()
    .trim()
    .min(1, "Cover letter cannot be empty")
    .max(10000),
});

const listQuery = z.object({
  // AUD-38 (Batch E): explicit paging over HTTP (default 500/cap 1000
  // enforced in the controller); without these the validateQuery strip
  // dropped limit/skip before the handler could honour them.
  limit: z.coerce.number().int().min(1).max(1000).optional(),
  skip: z.coerce.number().int().min(0).optional(),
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
});

// ─── Routes ────────────────────────────────────────────────────
router.post("/", validateBody(createApplicationSchema), createApplication);
router.get("/", validateQuery(listQuery), listApplications);
router.get("/:id", validateParams(idParamSchema), getApplication);
router.patch(
  "/:id/status",
  validateParams(idParamSchema),
  validateBody(statusUpdateSchema),
  updateStatus,
);
router.post(
  "/:id/notes",
  validateParams(idParamSchema),
  validateBody(noteSchema),
  addNote,
);
router.post(
  "/:id/reminders",
  validateParams(idParamSchema),
  validateBody(reminderSchema),
  addReminder,
);
router.patch(
  "/:id/outcome",
  validateParams(idParamSchema),
  validateBody(outcomeSchema),
  recordOutcome,
);
router.patch(
  "/:id/reminders/:rid/complete",
  validateParams(idRidParamSchema),
  completeReminder,
);
router.post(
  "/:id/cover-letter",
  validateParams(idParamSchema),
  generateCoverLetterForApplication,
);
router.put(
  "/:id/cover-letter",
  validateParams(idParamSchema),
  validateBody(coverLetterUpdateSchema),
  updateCoverLetter,
);
router.post(
  "/:id/cover-letter/pdf",
  validateParams(idParamSchema),
  downloadCoverLetterPDF,
);
router.delete("/:id", validateParams(idParamSchema), deleteApplication);

export default router;
