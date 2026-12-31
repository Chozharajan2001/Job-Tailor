import bcrypt from "bcryptjs";
import crypto from "crypto";
import jwt from "jsonwebtoken";
import type { Secret, SignOptions } from "jsonwebtoken";
import { config } from "../config/index.js";
import { ApiError } from "../middleware/error-handler.js";
import { User, IUser } from "../models/User.model.js";
import { ApiKey } from "../models/ApiKey.model.js";
import { ObjectId } from "mongoose";
import { sendPasswordResetEmail } from "./email.service.js";
import { auditLogger } from "./audit-logger.service.js";
import { logger } from "../utils/logger.js";

// ─── Types ──────────────────────────────────────────────────────────
interface TokenPayload {
  userId: string;
  email: string;
  /** Token version (AUD-36) - compared against User.tokenVersion by auth middleware */
  tv?: number;
}

interface RefreshTokenPayload extends TokenPayload {
  /** Unique session identifier (JWT `jti` claim) — one per device/login */
  sessionId: string;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  /** SHA-256 hex of the refresh token, stored per-session for equality lookups */
  refreshTokenHash: string;
  refreshTokenExpires: Date;
  sessionId: string;
}

interface FullUser {
  _id: any;
  email: string;
  firstName: string;
  lastName: string;
  role: "user" | "admin";
  isActive: boolean;
  tokenVersion: number;
  lastLoginAt?: Date;
  createdAt: Date;
  updatedAt: Date;
  passwordHash: string;
  loginAttempts: number;
  lockUntil?: Date;
  lastFailedLogin?: Date;
  resetPasswordToken?: string;
  resetPasswordExpires?: Date;
  emailVerificationToken?: string;
  emailVerificationExpires?: Date;
  activeSessions: Array<{
    sessionId: string;
    refreshTokenHash: string;
    prevRefreshTokenHash?: string;
    prevTokenRotatedAt?: Date;
    userAgent: string;
    ip: string;
    fingerprintHash?: string;
    createdAt: Date;
    lastUsedAt: Date;
  }>;
  toObject?: () => Record<string, unknown>;
}

interface SanitizedUser {
  _id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: "user" | "admin";
  isActive: boolean;
  lastLoginAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

interface RegisterInput {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
}

interface SessionData {
  sessionId: string;
  refreshTokenHash: string;
  userAgent: string;
  ip: string;
  fingerprintHash?: string;
  createdAt: Date;
  lastUsedAt: Date;
}

// ─── Token Generation ───────────────────────────────────────────────
function generateAccessToken(payload: TokenPayload): string {
  return jwt.sign(payload, config.jwt.secret as Secret, {
    expiresIn: config.jwt.expiry as SignOptions["expiresIn"],
  });
}

function generateRefreshToken(payload: RefreshTokenPayload): string {
  return jwt.sign(payload, config.jwt.refreshSecret as Secret, {
    expiresIn: config.jwt.refreshExpiry as SignOptions["expiresIn"],
    // Unique token id — guarantees a rotated token differs from its
    // predecessor even when issued within the same second (same iat)
    jwtid: crypto.randomUUID(),
  });
}

/**
 * Generate a cryptographically secure random token
 */
function generateSecureToken(): string {
  return crypto.randomBytes(32).toString("hex");
}

/**
 * Fast, deterministic hash for HIGH-ENTROPY tokens (refresh/verification/reset).
 * SHA-256 is appropriate here because the inputs are 256-bit random values —
 * unlike passwords, they don't need slow hashing, and equality lookups are possible.
 */
function sha256Token(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

/**
 * Valid bcrypt hash (12 rounds) of a throwaway random password, used for a
 * dummy compare when a login names an unknown account so the response time
 * does not reveal whether the email exists (AUD-35). Never a real credential.
 */
const DUMMY_PASSWORD_HASH =
  "$2a$12$a2mQg5YOSuwMS/A8Wph5I.mMLkca91GrOOyqKr5ctW9YfpZOv.T2u";

/**
 * How long a just-rotated refresh token may be replayed without tripping
 * reuse detection (AUD-09). Covers parallel-tab / retry races where a
 * second request is still carrying the pre-rotation cookie; beyond this
 * window a stale token is treated as genuine reuse and revokes all sessions.
 */
const REFRESH_REUSE_GRACE_MS = 10_000;

/**
 * Parse a human-friendly expiry string (e.g. '1h', '30m', '2d') into milliseconds.
 */
function parseExpiryMs(expiry: string): number {
  const match = expiry.match(/^(\d+)([mhd])$/);
  if (!match) return 60 * 60 * 1000; // fallback: 1 hour

  const value = parseInt(match[1], 10);
  const unit = match[2];

  switch (unit) {
    case "m":
      return value * 60 * 1000;
    case "h":
      return value * 60 * 60 * 1000;
    case "d":
      return value * 24 * 60 * 60 * 1000;
    default:
      return 60 * 60 * 1000;
  }
}

/**
 * Refresh-token lifetime in ms, derived from JWT_REFRESH_EXPIRE config.
 */
export function getRefreshExpiryMs(): number {
  return parseExpiryMs(config.jwt.refreshExpiry);
}

/**
 * Generate token pair for a session.
 * When `sessionId` is provided (token rotation), the session identity is kept
 * stable so replayed pre-rotation tokens can still be detected as reuse;
 * otherwise a fresh sessionId is created (new login).
 * The refresh token is stored hashed (SHA-256) per session.
 */
export async function generateTokens(
  user: { _id: string; email: string; tokenVersion?: number },
  sessionId?: string,
): Promise<TokenPair> {
  const resolvedSessionId = sessionId || crypto.randomUUID();
  const payload: RefreshTokenPayload = {
    userId: user._id.toString(),
    email: user.email,
    sessionId: resolvedSessionId,
  };

  const accessToken = generateAccessToken({
    userId: user._id.toString(),
    email: user.email,
    tv: user.tokenVersion ?? 0,
  });
  const refreshToken = generateRefreshToken(payload);
  const refreshTokenHash = sha256Token(refreshToken);
  const refreshTokenExpires = new Date(Date.now() + getRefreshExpiryMs());

  return {
    accessToken,
    refreshToken,
    refreshTokenHash,
    refreshTokenExpires,
    sessionId: resolvedSessionId,
  };
}

/**
 * Verify and decode a refresh token. Returns payload (incl. sessionId) if valid.
 */
export function verifyRefreshToken(token: string): RefreshTokenPayload | null {
  try {
    return jwt.verify(token, config.jwt.refreshSecret) as RefreshTokenPayload;
  } catch {
    return null;
  }
}

/**
 * Create a session object for tracking active sessions
 */
function createSession(
  sessionId: string,
  refreshTokenHash: string,
  userAgent: string,
  ip: string,
  fingerprintHash?: string,
): SessionData {
  return {
    sessionId,
    refreshTokenHash,
    userAgent,
    ip,
    fingerprintHash,
    createdAt: new Date(),
    lastUsedAt: new Date(),
  };
}

/**
 * Hash a fingerprint for storage
 */
function hashFingerprint(fingerprint: Record<string, string>): string {
  const str = JSON.stringify(fingerprint);
  return crypto.createHash("sha256").update(str).digest("hex");
}

// ─── Auth Operations ────────────────────────────────────────────────

/**
 * Register a new user account.
 * User must verify email before they can login.
 */
export async function registerUser(input: RegisterInput): Promise<{
  user: SanitizedUser;
  verificationToken: string;
  verificationExpires: Date;
}> {
  // Check for existing email
  const existingUser = await User.findOne({
    email: input.email.toLowerCase(),
  }).lean();
  if (existingUser) {
    throw new ApiError(
      409,
      "EMAIL_EXISTS",
      "An account with this email already exists",
    );
  }

  // Hash password
  const passwordHash = await bcrypt.hash(input.password, config.bcryptRounds);

  // Generate email verification token (plaintext sent via email; only the
  // SHA-256 hash is stored so the DB can be queried directly)
  const verificationToken = generateSecureToken();
  const verificationTokenHash = sha256Token(verificationToken);
  const verificationExpires = new Date(
    Date.now() + parseExpiryMs(config.emailVerificationExpiry),
  );

  // Create user (not verified yet)
  const user = await User.create({
    email: input.email.toLowerCase(),
    passwordHash,
    firstName: input.firstName.trim(),
    lastName: input.lastName.trim(),
    role: "user",
    emailVerified: false,
    emailVerificationToken: verificationTokenHash,
    emailVerificationExpires: verificationExpires,
    loginAttempts: 0,
    activeSessions: [],
  });

  // Send verification email
  // Note: We don't send tokens in response - user must verify email first
  // The actual email sending should be implemented in the controller

  return {
    user: sanitizeUser(user.toObject() as FullUser),
    verificationToken, // Only returned for email sending (not stored in DB)
    verificationExpires,
  };
}

/**
 * Verify email with token — single indexed lookup on the stored SHA-256 hash.
 */
export async function verifyEmail(token: string): Promise<void> {
  const matchedUser = await User.findOne({
    emailVerificationToken: sha256Token(token),
    emailVerificationExpires: { $gt: new Date() },
  }).lean();

  if (!matchedUser) {
    throw new ApiError(
      400,
      "INVALID_VERIFICATION_TOKEN",
      "Invalid or expired verification token.",
    );
  }

  // Mark email as verified and clear verification fields
  await User.findByIdAndUpdate(matchedUser._id, {
    emailVerified: true,
    $unset: { emailVerificationToken: 1, emailVerificationExpires: 1 },
  });

  auditLogger.emailVerified({
    userId: matchedUser._id.toString(),
    ip: "unknown",
  });
}

/**
 * Resend email verification. Rotates the stored token hash and
 * returns the plaintext token + expiry for the caller to email
 * (mirroring registerUser); null for unknown/verified emails.
 */
export interface ResendVerificationResult {
  email: string;
  verificationToken: string;
  verificationExpires: Date;
}

export async function resendVerificationEmail(
  email: string,
): Promise<ResendVerificationResult | null> {
  const user = await User.findOne({ email: email.toLowerCase() });

  // Always return silently — don't reveal whether email exists
  if (!user) {
    return null;
  }

  if (user.emailVerified) {
    return null; // Already verified
  }

  // Generate new verification token
  const verificationToken = generateSecureToken();
  const verificationTokenHash = sha256Token(verificationToken);
  const verificationExpires = new Date(
    Date.now() + parseExpiryMs(config.emailVerificationExpiry),
  );

  await User.findByIdAndUpdate(user._id, {
    emailVerificationToken: verificationTokenHash,
    emailVerificationExpires: verificationExpires,
  });

  auditLogger.emailVerificationSent({ email: user.email, ip: "unknown" });

  // Plaintext token returned for the controller to email, mirroring
  // the register flow (registerUser): only its SHA-256 hash is stored
  // above. Unknown / already-verified addresses return null above, so
  // callers keep silent-success semantics (no account enumeration).
  return {
    email: user.email,
    verificationToken,
    verificationExpires,
  };
}

/**
 * Authenticate user with email + password.
 * Includes brute force protection and email verification check.
 */
export async function loginUser(
  email: string,
  password: string,
  userAgent: string,
  ip: string,
  fingerprint?: Record<string, string>,
) {
  // Find user with password hash included
  const user = await User.findOne({ email: email.toLowerCase() })
    .select(
      "+passwordHash +loginAttempts +lockUntil +emailVerified +activeSessions",
    )
    .lean();

  // AUD-35: every login failure returns the same client-visible message so
  // unknown account / wrong password / locked / unverified / inactive are
  // not distinguishable; the distinct reason is kept in the audit log only.
  const invalidCredentials = (reason: string): never => {
    auditLogger.loginFailed({ email, ip, userAgent, reason });
    throw new ApiError(401, "INVALID_CREDENTIALS", "Invalid email or password");
  };

  if (!user) {
    // Dummy bcrypt compare so unknown-email logins take the same time as
    // real password checks (no timing enumeration).
    await bcrypt.compare(password, DUMMY_PASSWORD_HASH);
    auditLogger.loginFailed({
      email,
      ip,
      userAgent,
      reason: "User not found",
    });
    throw new ApiError(401, "INVALID_CREDENTIALS", "Invalid email or password");
  }

  // Verify password first (before locked/unverified/inactive gates) so
  // those gates cannot be probed without knowing the password.
  const isPasswordValid = await bcrypt.compare(password, user.passwordHash);
  if (!isPasswordValid) {
    // AUD-08: atomic $inc (no stale-read $set) so parallel guessing cannot
    // lose increments and defeat the lockout counter.
    const updated = await User.findOneAndUpdate(
      { _id: user._id },
      { $inc: { loginAttempts: 1 }, $set: { lastFailedLogin: new Date() } },
      { returnDocument: "after" },
    ).lean();
    const attempts = updated?.loginAttempts ?? (user.loginAttempts || 0) + 1;

    // Lock only on the transition into the locked state: the conditional
    // update does not extend an existing lock on further failures.
    if (attempts >= config.maxLoginAttempts) {
      const locked = await User.updateOne(
        {
          _id: user._id,
          loginAttempts: { $gte: config.maxLoginAttempts },
          $or: [
            { lockUntil: { $exists: false } },
            { lockUntil: null },
            { lockUntil: { $lte: new Date() } },
          ],
        },
        { $set: { lockUntil: new Date(Date.now() + config.lockoutDuration) } },
      );
      if (locked.modifiedCount > 0) {
        auditLogger.accountLocked({
          email,
          ip,
          attempts,
          lockDuration: config.lockoutDuration / (60 * 1000),
        });
      }
    }

    auditLogger.loginFailed({
      email,
      ip,
      userAgent,
      reason: "Invalid password",
      attempts,
    });
    throw new ApiError(401, "INVALID_CREDENTIALS", "Invalid email or password");
  }

  // Password is correct - still reject locked / unverified / inactive
  // accounts, with the unified message (reasons stay in the audit log).
  if (!user.isActive) {
    invalidCredentials("Account inactive");
  }

  if (user.lockUntil && user.lockUntil > new Date()) {
    auditLogger.accountLocked({
      email,
      ip,
      attempts: user.loginAttempts || 0,
      lockDuration: Math.ceil(
        (new Date(user.lockUntil).getTime() - Date.now()) / (60 * 1000),
      ),
    });
    invalidCredentials("Account locked");
  }

  if (!user.emailVerified) {
    invalidCredentials("Email not verified");
  }

  // Generate tokens
  const tokens = await generateTokens({
    _id: user._id.toString(),
    email: user.email,
    tokenVersion: user.tokenVersion ?? 0,
  });

  // Create session
  const fingerprintHash = fingerprint
    ? hashFingerprint(fingerprint)
    : undefined;
  const session = createSession(
    tokens.sessionId,
    tokens.refreshTokenHash,
    userAgent,
    ip,
    fingerprintHash,
  );

  // AUD-08: reset attempts and add the session with atomic operators in a
  // single conditional update - $push instead of replacing the whole
  // activeSessions array read earlier, so concurrent logins cannot lose
  // each other's sessions or resurrect revoked ones. The lockUntil
  // condition re-checks the lock at write time (a concurrent failure
  // burst may have locked the account since the read above).
  const now = new Date();
  const recorded = await User.updateOne(
    {
      _id: user._id,
      $or: [
        { lockUntil: { $exists: false } },
        { lockUntil: null },
        { lockUntil: { $lte: now } },
      ],
    },
    {
      $set: { loginAttempts: 0, lastLoginAt: now },
      $unset: { lockUntil: 1, lastFailedLogin: 1 },
      $push: { activeSessions: session },
    },
  );
  if (recorded.modifiedCount === 0) {
    auditLogger.accountLocked({
      email,
      ip,
      attempts: user.loginAttempts || 0,
      lockDuration: config.lockoutDuration / (60 * 1000),
    });
    invalidCredentials("Account locked");
  }

  // Enforce concurrent session limit atomically-ish: re-read fresh state
  // after the push and $pull only the specific oldest sessionIds beyond
  // the limit (never a whole-array replace).
  const fresh = await User.findById(user._id).select("activeSessions").lean();
  const sessions = fresh?.activeSessions || [];
  if (sessions.length > config.maxConcurrentSessions) {
    const excess = sessions.length - config.maxConcurrentSessions;
    const oldestIds = [...sessions]
      .sort(
        (a, b) =>
          (a.lastUsedAt?.getTime() ?? 0) - (b.lastUsedAt?.getTime() ?? 0) ||
          (a.createdAt?.getTime() ?? 0) - (b.createdAt?.getTime() ?? 0),
      )
      .slice(0, excess)
      .map((sessionEntry) => sessionEntry.sessionId)
      .filter((sessionId) => sessionId !== tokens.sessionId);
    if (oldestIds.length > 0) {
      await User.updateOne(
        { _id: user._id },
        { $pull: { activeSessions: { sessionId: { $in: oldestIds } } } },
      );
      auditLogger.sessionRevoked({
        userId: user._id.toString(),
        reason: "concurrent_limit",
        ip,
      });
    }
  }

  auditLogger.loginSuccess({
    userId: user._id.toString(),
    ip,
    userAgent,
    fingerprintHash,
  });

  return {
    user: sanitizeUser(user),
    ...tokens,
  };
}

/**
 * Refresh an access token using a valid refresh token.
 * Implements token rotation: the session's old refresh token is invalidated
 * and a new one issued. Each device/session rotates independently, so
 * multi-device logins work without interfering with each other.
 */
export async function refreshTokenService(
  refreshTokenString: string,
  userAgent: string,
  ip: string,
  fingerprint?: Record<string, string>,
): Promise<TokenPair> {
  const payload = verifyRefreshToken(refreshTokenString);
  if (!payload || !payload.sessionId) {
    throw new ApiError(
      401,
      "INVALID_REFRESH_TOKEN",
      "Invalid or expired refresh token. Please login again.",
    );
  }

  const presentedHash = sha256Token(refreshTokenString);

  // AUD-09: compare-and-swap rotation. Each attempt re-reads the session,
  // then rotates only if the stored hash still equals the hash this
  // request validated (checked via modifiedCount). A concurrent request
  // that loses the CAS re-reads: if it presented the just-rotated token
  // and that rotation happened within the grace window, it is a parallel
  // retry, not reuse - rotate again and succeed. Genuinely stale tokens
  // (beyond grace, or never issued for this session) still trigger
  // reuse detection and revoke all sessions.
  for (let attempt = 0; attempt < 5; attempt++) {
    const user = await User.findById(payload.userId).lean();

    if (!user || !user.isActive) {
      throw new ApiError(
        401,
        "AUTH_INVALID_TOKEN",
        "User not found or account deactivated.",
      );
    }

    const sessions = user.activeSessions || [];
    const session = sessions.find((s) => s.sessionId === payload.sessionId);

    if (!session) {
      // Session was revoked (logout / password change / security event)
      throw new ApiError(
        401,
        "INVALID_REFRESH_TOKEN",
        "Session expired. Please login again.",
      );
    }

    const isCurrent = session.refreshTokenHash === presentedHash;
    const rotatedAt = session.prevTokenRotatedAt
      ? new Date(session.prevTokenRotatedAt).getTime()
      : 0;
    const isGraceReuse =
      !isCurrent &&
      session.prevRefreshTokenHash === presentedHash &&
      rotatedAt > 0 &&
      Date.now() - rotatedAt <= REFRESH_REUSE_GRACE_MS;

    if (!isCurrent && !isGraceReuse) {
      // Hash mismatch on a known session - possible token reuse/forgery.
      // Revoke all sessions for this user as a security measure.
      await revokeAllUserTokens(user._id.toString(), "token_reuse_detected");
      auditLogger.tokenRevoked({
        userId: payload.userId,
        reason: "token_reuse_detected",
        ip,
      });
      throw new ApiError(
        401,
        "TOKEN_REUSE_DETECTED",
        "Security violation detected. Please login again.",
      );
    }

    // Rotate: new refresh token, SAME sessionId (so replaying the old token
    // hits this session, the prev-hash grace check, then reuse detection).
    const tokens = await generateTokens(
      {
        _id: user._id.toString(),
        email: user.email,
        tokenVersion: user.tokenVersion ?? 0,
      },
      payload.sessionId,
    );
    const fingerprintHash = fingerprint
      ? hashFingerprint(fingerprint)
      : undefined;
    const now = new Date();

    const rotated = await User.updateOne(
      {
        _id: user._id,
        activeSessions: {
          $elemMatch: {
            sessionId: payload.sessionId,
            refreshTokenHash: session.refreshTokenHash,
          },
        },
      },
      {
        $set: {
          "activeSessions.$[session].refreshTokenHash": tokens.refreshTokenHash,
          "activeSessions.$[session].prevRefreshTokenHash":
            session.refreshTokenHash,
          "activeSessions.$[session].prevTokenRotatedAt": now,
          "activeSessions.$[session].userAgent": userAgent,
          "activeSessions.$[session].ip": ip,
          "activeSessions.$[session].lastUsedAt": now,
          ...(fingerprintHash
            ? { "activeSessions.$[session].fingerprintHash": fingerprintHash }
            : {}),
        },
      },
      { arrayFilters: [{ "session.sessionId": payload.sessionId }] },
    );

    if (rotated.modifiedCount > 0) {
      auditLogger.tokenRefreshed({
        userId: payload.userId,
        ip,
        fingerprintHash,
      });
      return tokens;
    }
    // CAS lost to a concurrent rotation - loop to re-read and either take
    // the grace path (just-rotated token) or fail as session-expired/reuse.
  }

  throw new ApiError(
    401,
    "INVALID_REFRESH_TOKEN",
    "Session expired. Please login again.",
  );
}

/**
 * Revoke a specific session identified by its refresh token (logout)
 */
export async function revokeRefreshToken(
  refreshTokenString: string,
  reason: string = "logout",
): Promise<void> {
  const payload = verifyRefreshToken(refreshTokenString);
  if (!payload?.sessionId) return;

  await User.updateOne(
    { _id: payload.userId },
    { $pull: { activeSessions: { sessionId: payload.sessionId } } },
  );

  auditLogger.tokenRevoked({ userId: payload.userId, reason });
}

/**
 * Revoke all refresh tokens for a user (logout everywhere / password change)
 */
export async function revokeAllUserTokens(
  userId: string,
  reason: string = "security",
): Promise<void> {
  const user = await User.findById(userId).select("activeSessions").lean();
  const sessionCount = user?.activeSessions?.length || 0;

  await User.findByIdAndUpdate(userId, {
    activeSessions: [],
  });

  if (reason === "logout_all") {
    auditLogger.logoutAll({ userId, ip: "unknown", sessionCount });
  } else {
    auditLogger.allSessionsRevoked({
      userId,
      reason,
      ip: "unknown",
      sessionCount,
    });
  }
}

/**
 * Logout - revoke the specific session tied to the given refresh token.
 * Other devices/sessions remain valid.
 * The user is derived from the (verified) token, so the session being
 * removed always belongs to its real owner.
 */
export async function logout(
  userId: string,
  refreshTokenString?: string,
): Promise<void> {
  if (refreshTokenString) {
    const payload = verifyRefreshToken(refreshTokenString);
    if (payload?.sessionId) {
      await User.updateOne(
        { _id: payload.userId },
        { $pull: { activeSessions: { sessionId: payload.sessionId } } },
      );
    }
  }

  auditLogger.tokenRevoked({ userId, reason: "logout" });
}

/**
 * Request a password reset. Generates a token and sends reset email.
 * Always returns success to prevent user enumeration.
 */
export async function requestPasswordReset(
  email: string,
  ip: string,
): Promise<boolean> {
  const user = await User.findOne({ email: email.toLowerCase() });

  // Always return silently — don't reveal whether email exists
  if (!user) {
    return false;
  }

  // Generate a random token
  const plainToken = generateSecureToken();
  const hashedToken = sha256Token(plainToken);

  // Calculate expiry
  const expiresAt = new Date(
    Date.now() + parseExpiryMs(config.resetPasswordExpiry),
  );

  await User.findByIdAndUpdate(user._id, {
    resetPasswordToken: hashedToken,
    resetPasswordExpires: expiresAt,
  });

  // Build reset URL with frontend URL from config
  const resetUrl = `${config.email.frontendUrl}/reset-password/${plainToken}`;

  // Send password reset email. The HTTP layer keeps its generic success
  // response (no enumeration), but callers/tests can see a send failure
  // via the returned boolean; it is also error-logged here (AUD-37).
  const sent = await sendPasswordResetEmail(user.email, resetUrl, expiresAt);
  if (sent === false) {
    logger.error({ email: user.email }, "Password reset email failed to send");
  }

  auditLogger.passwordResetRequested({ email: user.email, ip });
  return sent !== false;
}

/**
 * Reset password using a valid token — single indexed lookup on the SHA-256 hash.
 */
export async function resetPassword(
  token: string,
  newPassword: string,
  ip: string,
): Promise<void> {
  // Hash the new password up front so claiming the token and setting the
  // password can happen in ONE atomic update (AUD-07): findOneAndUpdate
  // conditioned on the token hash + unexpired, $unset-ing the reset fields
  // in the same update. A concurrent replay finds no token and fails, so
  // the token is single-use even under parallel requests. The tokenVersion
  // bump (AUD-36) invalidates outstanding access tokens immediately.
  const passwordHash = await bcrypt.hash(newPassword, config.bcryptRounds);

  const claimed = await User.findOneAndUpdate(
    {
      resetPasswordToken: sha256Token(token),
      resetPasswordExpires: { $gt: new Date() },
    },
    {
      $set: { passwordHash, activeSessions: [] },
      $unset: { resetPasswordToken: 1, resetPasswordExpires: 1 },
      $inc: { tokenVersion: 1 },
    },
    { returnDocument: "after" },
  ).lean();

  if (!claimed) {
    throw new ApiError(
      400,
      "INVALID_RESET_TOKEN",
      "Invalid or expired reset token.",
    );
  }

  // A password reset is incident response for a compromised account —
  // long-lived extension API keys must die with the sessions, otherwise
  // the leaked jtk_ key keeps working after the "reset" that was meant
  // to lock the attacker out. New keys can be issued after reset.
  await ApiKey.updateMany(
    { userId: claimed._id, revokedAt: null },
    { $set: { revokedAt: new Date() } },
  );

  auditLogger.passwordResetCompleted({
    userId: claimed._id.toString(),
    ip,
  });
}

/**
 * Change password (authenticated user)
 */
export async function changePassword(
  userId: string,
  currentPassword: string,
  newPassword: string,
  ip: string,
): Promise<void> {
  const user = await User.findById(userId).select("+passwordHash").lean();

  if (!user) {
    throw new ApiError(404, "USER_NOT_FOUND", "User not found.");
  }

  const isPasswordValid = await bcrypt.compare(
    currentPassword,
    user.passwordHash,
  );
  if (!isPasswordValid) {
    throw new ApiError(
      401,
      "INVALID_CREDENTIALS",
      "Current password is incorrect.",
    );
  }

  const passwordHash = await bcrypt.hash(newPassword, config.bcryptRounds);

  // Revoke all sessions (security best practice). Also clear any pending
  // password-reset token so it cannot be used after this change (AUD-07)
  // and bump tokenVersion so outstanding access tokens die now (AUD-36).
  await User.findByIdAndUpdate(userId, {
    $set: { passwordHash, activeSessions: [] },
    $unset: { resetPasswordToken: 1, resetPasswordExpires: 1 },
    $inc: { tokenVersion: 1 },
  });

  // Same incident-response guarantee as resetPassword: changing the
  // password revokes every live API key for the account.
  await ApiKey.updateMany(
    { userId, revokedAt: null },
    { $set: { revokedAt: new Date() } },
  );

  auditLogger.passwordChanged({ userId, ip });
}

/**
 * Check if user account is locked
 */
export async function checkAccountLock(
  email: string,
): Promise<{ locked: boolean; lockUntil?: Date }> {
  const user = await User.findOne({ email: email.toLowerCase() })
    .select("lockUntil")
    .lean();

  if (!user) {
    return { locked: false };
  }

  if (user.lockUntil && user.lockUntil > new Date()) {
    return { locked: true, lockUntil: user.lockUntil };
  }

  return { locked: false };
}

// ─── Helpers ────────────────────────────────────────────────────

/** Remove sensitive fields from user object */
function sanitizeUser(user: FullUser): SanitizedUser {
  const sanitized: SanitizedUser = {
    _id: user._id.toString(),
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    role: user.role,
    isActive: user.isActive,
    lastLoginAt: user.lastLoginAt,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
  return sanitized;
}
