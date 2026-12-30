import { Request, Response } from "express";
import { User, type IEmailDigestPreferences } from "../models/User.model.js";
import { verifyUnsubscribeToken } from "../services/email-digest.service.js";

const DEFAULT_PREFS: IEmailDigestPreferences = {
  enabled: false,
  frequency: "weekly",
};

function publicPrefs(user: {
  emailDigest?: IEmailDigestPreferences | null;
}): IEmailDigestPreferences {
  return { ...DEFAULT_PREFS, ...(user.emailDigest ?? {}) };
}

/**
 * GET /api/v1/auth/me/email-digest - current digest preferences.
 */
export async function getEmailDigestPreferences(
  req: Request,
  res: Response,
): Promise<void> {
  const user = await User.findById(req.user!.userId)
    .select("emailDigest")
    .lean()
    .exec();
  if (!user) {
    res.status(404).json({
      success: false,
      error: { code: "USER_NOT_FOUND", message: "User account not found." },
    });
    return;
  }
  res.json({ success: true, data: { emailDigest: publicPrefs(user) } });
}

/**
 * PUT /api/v1/auth/me/email-digest - merge-update digest preferences.
 * Body validated by route Zod schema: { enabled?, frequency? }.
 */
export async function updateEmailDigestPreferences(
  req: Request,
  res: Response,
): Promise<void> {
  const user = await User.findById(req.user!.userId).exec();
  if (!user) {
    res.status(404).json({
      success: false,
      error: { code: "USER_NOT_FOUND", message: "User account not found." },
    });
    return;
  }
  const current = publicPrefs(user);
  user.emailDigest = {
    ...current,
    ...(req.body.enabled !== undefined ? { enabled: req.body.enabled } : {}),
    ...(req.body.frequency !== undefined
      ? { frequency: req.body.frequency }
      : {}),
  };
  await user.save();
  res.json({ success: true, data: { emailDigest: publicPrefs(user) } });
}

/**
 * GET /api/v1/auth/me/email-digest/unsubscribe?token=... - one-click
 * unsubscribe from the digest email footer. Public by design (the token
 * is the credential: HMAC-signed, 30-day expiry, timing-safe compare).
 * Already-unsubscribed is a success, not an error.
 */
export async function unsubscribeEmailDigest(
  req: Request,
  res: Response,
): Promise<void> {
  const token = typeof req.query.token === "string" ? req.query.token : "";
  const userId = token ? verifyUnsubscribeToken(token) : null;
  if (!userId) {
    res.status(400).json({
      success: false,
      error: {
        code: "INVALID_UNSUBSCRIBE_TOKEN",
        message: "This unsubscribe link is invalid or expired.",
      },
    });
    return;
  }
  const user = await User.findById(userId).exec();
  if (user) {
    user.emailDigest = { ...publicPrefs(user), enabled: false };
    await user.save();
  }
  res.json({
    success: true,
    data: {
      message:
        "Email digests disabled. You can re-enable them any time in Settings.",
    },
  });
}
