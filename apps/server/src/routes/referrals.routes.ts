import { Router } from "express";
import { z } from "zod";
import { authenticate } from "../middleware/auth.middleware.js";
import {
  approveHandler,
  closeHandler,
  composeHandler,
  createContactHandler,
  deleteContactHandler,
  findReferralsHandler,
  followUpHandler,
  getOutreachHandler,
  importContactsHandler,
  listContactsHandler,
  listOutreachHandler,
  pollRepliesHandler,
  sendFollowUpHandler,
  sendHandler,
} from "../controllers/referrals.controller.js";
import { validateBody, validateParams } from "../middleware/validation.js";

const router = Router();
router.use(authenticate);

// Exported for tests; services re-validate behind this layer.
export const createContactSchema = z.object({
  firstName: z.string().min(1).max(120),
  lastName: z.string().max(120).optional(),
  email: z.string().max(320).optional(),
  linkedinUrl: z.string().max(500).optional(),
  company: z.string().max(200).optional(),
  title: z.string().max(200).optional(),
  notes: z.string().max(2000).optional(),
});

export const importContactsSchema = z.object({
  csv: z.string().min(1).max(2_000_000),
});

export const findReferralsSchema = z.object({
  jobId: z.string().min(1),
});

export const composeOutreachSchema = z.object({
  jobId: z.string().min(1),
  contactId: z.string().min(1),
});

const idParamSchema = z.object({ id: z.string().min(1) });

router.get("/contacts", listContactsHandler);
router.post(
  "/contacts",
  validateBody(createContactSchema),
  createContactHandler,
);
router.post(
  "/contacts/import",
  validateBody(importContactsSchema),
  importContactsHandler,
);
router.delete(
  "/contacts/:id",
  validateParams(idParamSchema),
  deleteContactHandler,
);

router.post("/find", validateBody(findReferralsSchema), findReferralsHandler);

router.get("/outreach", listOutreachHandler);
router.post(
  "/outreach/compose",
  validateBody(composeOutreachSchema),
  composeHandler,
);
router.get("/outreach/:id", validateParams(idParamSchema), getOutreachHandler);
router.post(
  "/outreach/:id/approve",
  validateParams(idParamSchema),
  approveHandler,
);
router.post("/outreach/:id/send", validateParams(idParamSchema), sendHandler);
router.post(
  "/outreach/:id/poll-replies",
  validateParams(idParamSchema),
  pollRepliesHandler,
);
router.post(
  "/outreach/:id/follow-up",
  validateParams(idParamSchema),
  followUpHandler,
);
router.post(
  "/outreach/:id/send-follow-up",
  validateParams(idParamSchema),
  sendFollowUpHandler,
);
router.post("/outreach/:id/close", validateParams(idParamSchema), closeHandler);

export default router;
