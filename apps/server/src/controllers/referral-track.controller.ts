import { Request, Response } from "express";
import {
  recordClick,
  recordOpen,
} from "../services/referral-outreach.service.js";

/**
 * Public tracking beacons (#15). Mounted WITHOUT auth (mail clients
 * fetch them): the unguessable per-outreach token is the only key.
 * Open always returns the same 1x1 GIF so unknown tokens are
 * indistinguishable; click records then redirects to the target.
 */
const PIXEL_GIF = Buffer.from(
  "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
  "base64",
);

export async function trackOpen(req: Request, res: Response): Promise<void> {
  await recordOpen(String(req.params.token));
  res
    .status(200)
    .type("image/gif")
    .setHeader("Cache-Control", "no-store")
    .send(PIXEL_GIF);
}

export async function trackClick(req: Request, res: Response): Promise<void> {
  const target = typeof req.query.url === "string" ? req.query.url : "";
  const recorded = await recordClick(String(req.params.token));
  if (!recorded || !/^https?:\/\//i.test(target)) {
    res.status(404).json({
      success: false,
      error: {
        code: "TRACKING_NOT_FOUND",
        message: "Tracking link not found.",
      },
    });
    return;
  }
  res.redirect(302, target);
}
