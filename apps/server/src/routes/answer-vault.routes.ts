import { Router } from "express";
import { z } from "zod";
import { authenticate } from "../middleware/auth.middleware.js";
import {
  createAnswerHandler,
  deleteAllAnswersHandler,
  deleteAnswerHandler,
  exportAnswers,
  listAnswersHandler,
  matchAnswerHandler,
  updateAnswerHandler,
} from "../controllers/answer-vault.controller.js";
import { validateBody, validateParams } from "../middleware/validation.js";

const router = Router();
router.use(authenticate);

const scopeSchema = z.enum(["global", "company", "job"]);
const sourceSchema = z.enum(["user-typed", "correction", "ai-suggested"]);

// Exported for tests; the service re-validates (defense in depth).
export const createAnswerSchema = z.object({
  question: z.string().min(1).max(500),
  answer: z.string().min(1).max(4000),
  scope: scopeSchema.optional(),
  scopeId: z.string().max(200).optional(),
  source: sourceSchema.optional(),
});

export const updateAnswerSchema = z
  .object({
    question: z.string().min(1).max(500).optional(),
    answer: z.string().min(1).max(4000).optional(),
    scope: scopeSchema.optional(),
    scopeId: z.string().max(200).optional(),
    source: sourceSchema.optional(),
  })
  .refine((d) => Object.keys(d).length > 0, {
    message: "Provide at least one field to update.",
  });

export const matchAnswerSchema = z.object({
  question: z.string().min(1).max(500),
  company: z.string().max(200).optional(),
  jobId: z.string().max(100).optional(),
});

const idParamSchema = z.object({ id: z.string().min(1) });

router.get("/", listAnswersHandler);
router.get("/export", exportAnswers);
router.post("/", validateBody(createAnswerSchema), createAnswerHandler);
router.post("/match", validateBody(matchAnswerSchema), matchAnswerHandler);
router.put(
  "/:id",
  validateParams(idParamSchema),
  validateBody(updateAnswerSchema),
  updateAnswerHandler,
);
router.delete("/", deleteAllAnswersHandler);
router.delete("/:id", validateParams(idParamSchema), deleteAnswerHandler);

export default router;
