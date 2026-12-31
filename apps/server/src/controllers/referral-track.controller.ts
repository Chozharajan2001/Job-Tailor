import { Request, Response } from "express";
import {
  recordClick,
  recordOpen,
} from "../services/referral-outreach.service.js";
import {
  isHttpsRedirectTarget,
  verifyReferralClickSignature,
} from "../services/gmail-outreach.service.js";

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

function sendTrackingNotFound(res: Response): void {
  res.status(404).json({
    success: false,
    error: {
      code: "TRACKING_NOT_FOUND",
      message: "Tracking link not found.",
    },
  });
}

export async function trackClick(req: Request, res: Response): Promise<void> {
  const token = String(req.params.token);
  const target = typeof req.query.url === "string" ? req.query.url : "";
  const sig = typeof req.query.sig === "string" ? req.query.sig : "";
  // AUD-05: a bare ?url= is an open redirect for any token holder.
  // The target must be https AND carry a valid purpose-prefixed HMAC
  // over {token, url} (see gmail-outreach.service.ts). Unsigned,
  // tampered, or mismatched links get the same 404 as an unknown
  // token -- and record no click.
  if (
    !isHttpsRedirectTarget(target) ||
    !verifyReferralClickSignature(token, target, sig)
  ) {
    sendTrackingNotFound(res);
    return;
  }
  const recorded = await recordClick(token);
  if (!recorded) {
    sendTrackingNotFound(res);
    return;
  }
  res.redirect(302, target);
}
