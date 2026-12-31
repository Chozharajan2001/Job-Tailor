import { Request, Response } from "express";
import {
  registerUser,
  loginUser,
  refreshTokenService,
  requestPasswordReset,
  resetPassword,
  verifyEmail,
  resendVerificationEmail,
  logout as logoutService,
  revokeAllUserTokens,
  changePassword,
  getRefreshExpiryMs,
} from "../services/auth.service.js";
import { sendVerificationEmail } from "../services/email.service.js";
import { User } from "../models/User.model.js";
import { config } from "../config/index.js";
import { checkRegistration } from "../utils/registration-gate.js";
import { logger } from "../utils/logger.js";

interface RegisterResult {
  user: {
    _id: string;
    email: string;
    firstName: string;
    lastName: string;
    role: "user" | "admin";
    isActive: boolean;
    lastLoginAt?: Date;
    createdAt: Date;
    updatedAt: Date;
  };
  verificationToken: string;
  verificationExpires: Date;
}

/**
 * POST /api/v1/auth/register
 * Register a new user account. Returns verification token for email sending.
 */
export async function register(req: Request, res: Response): Promise<void> {
  const { email, password, firstName, lastName } = req.body;

  // H7: registration is the only door into the paid AI endpoints, so it is
  // gated by environment before a single User document is created.
  const decision = checkRegistration(email);
  if (!decision.allowed) {
    res.status(403).json({
      success: false,
      error: {
        code: decision.code,
        message: "Registration is not available for this address",
      },
    });
    return;
  }

  const result: RegisterResult = await registerUser({
    email,
    password,
    firstName,
    lastName,
  });

  // Send verification email — token travels as a query param because the
  // client route is /verify-email (the page reads `?token=`)
  const verificationUrl = `${config.email.frontendUrl}/verify-email?token=${result.verificationToken}`;
  const sent = await sendVerificationEmail(
    result.user.email,
    verificationUrl,
    result.verificationExpires,
  );
  if (sent === false) {
    logger.error(
      { email: result.user.email },
      "Verification email failed to send",
    );
  }

  res.status(201).json({
    success: true,
    data: {
      user: result.user,
      message:
        "Registration successful. Please check your email to verify your account.",
      verificationExpires: result.verificationExpires,
    },
  });
}

/**
 * POST /api/v1/auth/verify-email
 * Verify email with token from email link
 */
export async function verifyEmailHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const { token } = req.body;

  if (!token) {
    res.status(400).json({
      success: false,
      error: {
        code: "MISSING_TOKEN",
        message: "Verification token is required.",
      },
    });
    return;
  }

  await verifyEmail(token);

  res.json({
    success: true,
    data: { message: "Email verified successfully. You can now log in." },
  });
}

/**
 * Rotate a verification token (service) and actually email it,
 * mirroring the register flow: build the /verify-email?token= URL
 * from config and hand it to sendVerificationEmail. Unknown or
 * already-verified addresses resolve null in the service, so this
 * is a no-op for them and the handler still answers with the same
 * generic success message (no account enumeration).
 */
async function dispatchResendVerificationEmail(email: string): Promise<void> {
  const result = await resendVerificationEmail(email);
  if (!result) {
    return;
  }
  const verificationUrl = `${config.email.frontendUrl}/verify-email?token=${result.verificationToken}`;
  const sent = await sendVerificationEmail(
    result.email,
    verificationUrl,
    result.verificationExpires,
  );
  if (sent === false) {
    // Generic success is still returned to the client (no enumeration);
    // the failure is visible to operators/internal callers via this log
    // and the boolean result of sendVerificationEmail.
    logger.error({ email: result.email }, "Verification email failed to send");
  }
}

/**
 * POST /api/v1/auth/resend-verification
 * Resend email verification link
 */
export async function resendVerification(
  req: Request,
  res: Response,
): Promise<void> {
  const { email } = req.body;

  if (!email) {
    res.status(400).json({
      success: false,
      error: { code: "MISSING_EMAIL", message: "Email is required." },
    });
    return;
  }

  await dispatchResendVerificationEmail(email);

  res.json({
    success: true,
    data: {
      message:
        "If an account with that email exists and is unverified, a new verification link has been sent.",
    },
  });
}

/**
 * POST /api/v1/auth/login
 * Authenticate with email + password. Returns JWT tokens.
 */
export async function login(req: Request, res: Response): Promise<void> {
  const { email, password } = req.body;

  if (!email || !password) {
    res.status(400).json({
      success: false,
      error: {
        code: "MISSING_CREDENTIALS",
        message: "Email and password are required.",
        details: !email
          ? [{ field: "email", message: "Email is required" }]
          : [{ field: "password", message: "Password is required" }],
      },
    });
    return;
  }

  // Extract client info for security logging
  const userAgent = req.headers["user-agent"] || "unknown";
  const ip = req.ip || req.socket.remoteAddress || "unknown";
  const fingerprint = req.body.fingerprint; // Optional client fingerprint

  const result = await loginUser(email, password, userAgent, ip, fingerprint);

  // Refresh token is delivered ONLY as an httpOnly cookie — never in the
  // response body, so an XSS vulnerability cannot exfiltrate it.
  const refreshMaxAge = getRefreshExpiryMs();
  res.cookie("refreshToken", result.refreshToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: refreshMaxAge,
    path: "/api/v1/auth",
  });

  res.status(200).json({
    success: true,
    data: {
      user: result.user,
      accessToken: result.accessToken,
    },
  });
}

/**
 * POST /api/v1/auth/refresh
 * Exchange a valid refresh token for a new access token pair.
 * Implements token rotation.
 */
export async function refresh(req: Request, res: Response): Promise<void> {
  // Get refresh token from cookie or body
  const refreshTokenString =
    req.cookies?.refreshToken || req.body?.refreshToken;

  if (!refreshTokenString) {
    res.status(401).json({
      success: false,
      error: {
        code: "REFRESH_TOKEN_MISSING",
        message: "Refresh token is required.",
      },
    });
    return;
  }

  // Extract client info
  const userAgent = req.headers["user-agent"] || "unknown";
  const ip = req.ip || req.socket.remoteAddress || "unknown";
  const fingerprint = req.body.fingerprint;

  const tokens = await refreshTokenService(
    refreshTokenString,
    userAgent,
    ip,
    fingerprint,
  );

  // Rotate the cookie with the new refresh token (config-driven lifetime)
  res.cookie("refreshToken", tokens.refreshToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: getRefreshExpiryMs(),
    path: "/api/v1/auth",
  });

  res.status(200).json({
    success: true,
    data: {
      accessToken: tokens.accessToken,
    },
  });
}

/**
 * GET /api/v1/auth/me
 * Return current authenticated user's profile info.
 */
export async function getMe(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({
      success: false,
      error: { code: "UNAUTHENTICATED", message: "Not authenticated." },
    });
    return;
  }

  // Explicit allowlist (AUD-41): never return password hashes, session
  // tokens, reset/verification token hashes, or lockout internals.
  const user = await User.findById(req.user.userId)
    .select(
      "email firstName lastName role isActive emailVerified emailDigest lastLoginAt createdAt updatedAt",
    )
    .lean();

  if (!user) {
    res.status(404).json({
      success: false,
      error: { code: "USER_NOT_FOUND", message: "User account not found." },
    });
    return;
  }

  res.json({ success: true, data: { user } });
}

/**
 * POST /api/v1/auth/logout
 * Invalidate current session by revoking refresh token.
 */
export async function logoutHandler(
  req: Request,
  res: Response,
): Promise<void> {
  if (!req.user) {
    res.status(401).json({
      success: false,
      error: { code: "UNAUTHENTICATED", message: "Not authenticated." },
    });
    return;
  }

  const refreshTokenString =
    req.cookies?.refreshToken || req.body?.refreshToken;

  await logoutService(req.user.userId, refreshTokenString);

  // Clear cookie
  res.clearCookie("refreshToken", { path: "/api/v1/auth" });

  res.json({ success: true, data: { message: "Logged out successfully." } });
}

/**
 * POST /api/v1/auth/logout-all
 * Revoke all sessions for the user (logout everywhere)
 */
export async function logoutAll(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({
      success: false,
      error: { code: "UNAUTHENTICATED", message: "Not authenticated." },
    });
    return;
  }

  await revokeAllUserTokens(req.user.userId, "logout_all");

  // Clear cookie
  res.clearCookie("refreshToken", { path: "/api/v1/auth" });

  res.json({
    success: true,
    data: { message: "Logged out from all devices." },
  });
}

/**
 * POST /api/v1/auth/forgot-password
 * Request a password reset link (sent via email).
 */
export async function forgotPassword(
  req: Request,
  res: Response,
): Promise<void> {
  const { email } = req.body;
  const ip = req.ip || req.socket.remoteAddress || "unknown";

  await requestPasswordReset(email, ip);

  res.json({
    success: true,
    data: {
      message:
        "If an account with that email exists, a password reset link has been sent to your email.",
    },
  });
}

/**
 * POST /api/v1/auth/reset-password
 * Reset password using a valid token.
 */
export async function resetPasswordHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const { token, password } = req.body;
  const ip = req.ip || req.socket.remoteAddress || "unknown";

  await resetPassword(token, password, ip);

  res.json({
    success: true,
    data: { message: "Password has been reset successfully." },
  });
}

/**
 * POST /api/v1/auth/change-password
 * Change password for authenticated user
 */
export async function changePasswordHandler(
  req: Request,
  res: Response,
): Promise<void> {
  if (!req.user) {
    res.status(401).json({
      success: false,
      error: { code: "UNAUTHENTICATED", message: "Not authenticated." },
    });
    return;
  }

  const { currentPassword, newPassword } = req.body;
  const ip = req.ip || req.socket.remoteAddress || "unknown";

  if (!currentPassword || !newPassword) {
    res.status(400).json({
      success: false,
      error: {
        code: "MISSING_FIELDS",
        message: "Current password and new password are required.",
      },
    });
    return;
  }

  await changePassword(req.user.userId, currentPassword, newPassword, ip);

  res.json({
    success: true,
    data: {
      message:
        "Password changed successfully. You have been logged out from all devices.",
    },
  });
}

/**
 * POST /api/v1/auth/resend-verification
 * Resend email verification link
 */
export async function resendVerificationHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const { email } = req.body;

  if (!email) {
    res.status(400).json({
      success: false,
      error: { code: "MISSING_EMAIL", message: "Email is required." },
    });
    return;
  }

  await dispatchResendVerificationEmail(email);

  res.json({
    success: true,
    data: {
      message:
        "If an account with that email exists and is unverified, a new verification link has been sent.",
    },
  });
}
