import { Router } from "express";
import { z } from "zod";
import rateLimit from "express-rate-limit";
import { authenticate } from "../middleware/auth.middleware.js";
import {
  connectGoogle,
  disconnect,
  exportToGoogle,
  googleCallback,
  googleStatus,
  importFromGoogle,
  pickerToken,
} from "../controllers/google.controller.js";
import { validateBody, validateParams } from "../middleware/validation.js";

const router = Router();

// OAuth callback: Google redirects here with no JobTailor JWT; the
// signed state parameter binds the exchange to the initiating user.
router.get("/callback", googleCallback);

// Everything below requires a signed-in user.
router.use(authenticate);

const driveRateLimiter = rateLimit({
  windowMs: 60_000,
  max: 30,
  message: {
    success: false,
    error: {
      code: "RATE_LIMITED",
      message: "Too many Google requests, please slow down.",
    },
  },
  standardHeaders: true,
  legacyHeaders: false,
});

const importSchema = z.object({
  fileId: z.string().min(1).max(200),
});
const idParamSchema = z.object({ id: z.string().min(1) });

router.get("/connect", connectGoogle);
router.get("/status", googleStatus);
router.post("/disconnect", disconnect);
router.get("/picker-token", driveRateLimiter, pickerToken);
router.post(
  "/import",
  driveRateLimiter,
  validateBody(importSchema),
  importFromGoogle,
);
router.post(
  "/export/:id",
  driveRateLimiter,
  validateParams(idParamSchema),
  exportToGoogle,
);

export default router;
