import { Request, Response } from "express";
import {
  getSummary,
  updateSettings,
  InvalidGamificationSettingsError,
} from "../services/gamification.service.js";

/**
 * GET /api/v1/gamification/me (#22) - points/streak/goals/badges summary
 * for the dashboard surface. Derived server-side from the points ledger.
 */
export async function getGamificationMe(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = req.user!.userId;
  const summary = await getSummary(userId);
  res.json({ success: true, data: summary });
}

/**
 * PUT /api/v1/gamification/settings (#22) - opt-out toggle and daily
 * goals. Body shape is enforced by Zod in the routes layer; the service
 * re-validates ranges (defense in depth) and maps failures to 400 here.
 */
export async function updateGamificationSettings(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = req.user!.userId;
  try {
    const summary = await updateSettings(userId, {
      optOut: req.body.optOut,
      dailyGoals: req.body.dailyGoals,
    });
    res.json({ success: true, data: summary });
  } catch (err) {
    if (err instanceof InvalidGamificationSettingsError) {
      res.status(400).json({
        success: false,
        error: { code: err.code, message: err.message },
      });
      return;
    }
    throw err;
  }
}
