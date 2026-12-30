import { Router } from "express";
import { z } from "zod";
import { authenticate } from "../middleware/auth.middleware.js";
import {
  getGamificationMe,
  updateGamificationSettings,
} from "../controllers/gamification.controller.js";
import { validateBody } from "../middleware/validation.js";
import { MAX_DAILY_GOAL } from "../services/gamification.service.js";

const router = Router();
router.use(authenticate);

// ??? Validation Schemas ????????????????????????????????????????
// Exported for tests. The service re-validates ranges behind this layer.
export const updateGamificationSettingsSchema = z
  .object({
    optOut: z.boolean().optional(),
    dailyGoals: z
      .object({
        tailored: z.number().int().min(0).max(MAX_DAILY_GOAL).optional(),
        applied: z.number().int().min(0).max(MAX_DAILY_GOAL).optional(),
      })
      .optional(),
  })
  .refine((d) => d.optOut !== undefined || d.dailyGoals !== undefined, {
    message: "Provide optOut and/or dailyGoals to update.",
  });

// ??? Routes ????????????????????????????????????????????????????
router.get("/me", getGamificationMe);
router.put(
  "/settings",
  validateBody(updateGamificationSettingsSchema),
  updateGamificationSettings,
);

export default router;
