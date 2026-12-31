/**
 * AUD-07/08/09/35/36/37(email)/41 regression tests (audit 2026-12-31, Batch C).
 *
 * - AUD-07: reset token claim is atomic/single-use; changePassword clears
 *   any pending reset token and bumps tokenVersion.
 * - AUD-08: login attempts use atomic $inc + conditional lock; sessions
 *   are added with $push and trimmed with $pull (no whole-array replace).
 * - AUD-09: refresh rotation is compare-and-swap on the old refresh hash
 *   with a short grace window for just-rotated tokens; genuinely stale
 *   tokens beyond grace still trigger reuse detection (revoke all).
 * - AUD-35: login failures are unified (unknown/wrong/locked/unverified/
 *   inactive indistinguishable to the client); lockout counting preserved.
 * - AUD-36: access tokens carry `tv`; middleware rejects mismatched tv,
 *   treats missing tv as 0, bump on password change/reset only.
 * - AUD-37 (email): send failures surface as `false` + error log, while
 *   HTTP responses keep their generic success shape.
 * - AUD-41: GET /auth/me uses an explicit allowlist (no token hashes,
 *   no lockout internals).
 */
import {
  describe,
  it,
  expect,
  vi,
  beforeAll,
  afterAll,
  beforeEach,
} from "vitest";
import { Request, Response } from "express";
import crypto from "crypto";
import jwt from "jsonwebtoken";
import { connectTestDb, disconnectTestDb } from "./helpers/test-db.js";
import { User } from "../models/User.model.js";
import { config } from "../config/index.js";

const mailControl = vi.hoisted(() => ({
  resetResult: true as boolean | undefined,
  verifyResult: true as boolean | undefined,
}));

vi.mock("../services/email.service.js", () => ({
  sendPasswordResetEmail: vi.fn(async () => mailControl.resetResult),
  sendVerificationEmail: vi.fn(async () => mailControl.verifyResult),
}));

import {
  registerUser,
  verifyEmail,
  loginUser,
  refreshTokenService,
  resetPassword,
  changePassword,
  requestPasswordReset,
  logout,
} from "../services/auth.service.js";
import {
  getMe,
  register as registerHandler,
  resendVerification,
} from "../controllers/auth.controller.js";
import { authenticate } from "../middleware/auth.middleware.js";
import { logger } from "../utils/logger.js";

process.env.NODE_ENV = "test";

const PASSWORD = "SecurePassword123!";

function sha256(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

async function makeUser(
  email: string,
  opts: { verified?: boolean; isActive?: boolean } = {},
): Promise<string> {
  const registered = await registerUser({
    email,
    password: PASSWORD,
    firstName: "Batch",
    lastName: "C",
  });
  if (opts.verified !== false) {
    await verifyEmail(registered.verificationToken);
  }
  if (opts.isActive === false) {
    await User.updateOne({ email }, { $set: { isActive: false } });
  }
  return registered.user._id;
}

async function setResetToken(
  userId: string,
  plainToken: string,
): Promise<void> {
  await User.findByIdAndUpdate(userId, {
    resetPasswordToken: sha256(plainToken),
    resetPasswordExpires: new Date(Date.now() + 10 * 60 * 1000),
  });
}

async function backdateRotation(
  userId: string,
  sessionId: string,
): Promise<void> {
  await User.updateOne(
    { _id: userId },
    {
      $set: {
        "activeSessions.$[session].prevTokenRotatedAt": new Date(
          Date.now() - 60_000,
        ),
      },
    },
    { arrayFilters: [{ "session.sessionId": sessionId }] },
  );
}

interface AuthRunResult {
  status: number;
  body: unknown;
  nextCalled: boolean;
}

async function runAuthenticate(token: string): Promise<AuthRunResult> {
  const req = {
    headers: { authorization: `Bearer ${token}` },
  } as unknown as Request;
  let status = 200;
  let body: unknown;
  let nextCalled = false;
  const res = {
    status(code: number) {
      status = code;
      return this;
    },
    json(payload: unknown) {
      body = payload;
      return this;
    },
  } as unknown as Response;
  await authenticate(req, res, () => {
    nextCalled = true;
  });
  return { status, body, nextCalled };
}

function mockRes() {
  return {
    statusCode: 200,
    body: undefined as unknown,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: unknown) {
      this.body = payload;
      return this;
    },
    cookie() {
      return this;
    },
    clearCookie() {
      return this;
    },
  };
}

beforeAll(async () => {
  await connectTestDb();
});

afterAll(async () => {
  await disconnectTestDb();
});

beforeEach(() => {
  mailControl.resetResult = true;
  mailControl.verifyResult = true;
});

describe("AUD-35 unified login failures", () => {
  it("unknown, wrong password, unverified and inactive all look identical", async () => {
    await makeUser("batchc-uni-verified@test.dev");
    await makeUser("batchc-uni-unverified@test.dev", { verified: false });
    await makeUser("batchc-uni-inactive@test.dev", { isActive: false });

    const attempts: Array<() => Promise<unknown>> = [
      () =>
        loginUser(
          "batchc-uni-unknown@test.dev",
          PASSWORD,
          "test-agent",
          "127.0.0.1",
        ),
      () =>
        loginUser(
          "batchc-uni-verified@test.dev",
          "WrongPassword!1",
          "test-agent",
          "127.0.0.1",
        ),
      () =>
        loginUser(
          "batchc-uni-unverified@test.dev",
          PASSWORD,
          "test-agent",
          "127.0.0.1",
        ),
      () =>
        loginUser(
          "batchc-uni-inactive@test.dev",
          PASSWORD,
          "test-agent",
          "127.0.0.1",
        ),
    ];

    for (const attempt of attempts) {
      await expect(attempt()).rejects.toMatchObject({
        code: "INVALID_CREDENTIALS",
        message: "Invalid email or password",
      });
    }
  }, 30000);

  it("locked account rejects even the correct password with the unified message, and lockout counting is preserved", async () => {
    const userId = await makeUser("batchc-lock@test.dev");
    const max = config.maxLoginAttempts;

    for (let i = 0; i < max; i++) {
      await expect(
        loginUser(
          "batchc-lock@test.dev",
          "WrongPassword!1",
          "test-agent",
          "127.0.0.1",
        ),
      ).rejects.toMatchObject({ code: "INVALID_CREDENTIALS" });
    }

    const locked = await User.findById(userId).lean();
    expect(locked!.loginAttempts).toBeGreaterThanOrEqual(max);
    expect(locked!.lockUntil!.getTime()).toBeGreaterThan(Date.now());

    await expect(
      loginUser("batchc-lock@test.dev", PASSWORD, "test-agent", "127.0.0.1"),
    ).rejects.toMatchObject({
      code: "INVALID_CREDENTIALS",
      message: "Invalid email or password",
    });
  }, 30000);
});

describe("AUD-08 atomic login attempts and sessions", () => {
  it("parallel failed logins each increment attempts and lock the account", async () => {
    const userId = await makeUser("batchc-parallel-fail@test.dev");
    const max = config.maxLoginAttempts;

    const results = await Promise.allSettled(
      Array.from({ length: max }, () =>
        loginUser(
          "batchc-parallel-fail@test.dev",
          "WrongPassword!1",
          "test-agent",
          "127.0.0.1",
        ),
      ),
    );
    expect(results.every((r) => r.status === "rejected")).toBe(true);

    const dbUser = await User.findById(userId).lean();
    expect(dbUser!.loginAttempts).toBe(max);
    expect(dbUser!.lockUntil!.getTime()).toBeGreaterThan(Date.now());
  }, 30000);

  it("parallel successful logins each record their own session", async () => {
    const userId = await makeUser("batchc-parallel-ok@test.dev");

    const results = await Promise.all([
      loginUser("batchc-parallel-ok@test.dev", PASSWORD, "dev-a", "10.0.0.1"),
      loginUser("batchc-parallel-ok@test.dev", PASSWORD, "dev-b", "10.0.0.2"),
      loginUser("batchc-parallel-ok@test.dev", PASSWORD, "dev-c", "10.0.0.3"),
    ]);

    const dbUser = await User.findById(userId).lean();
    const sessionIds = (dbUser!.activeSessions || []).map((s) => s.sessionId);
    expect(sessionIds).toHaveLength(3);
    for (const result of results) {
      expect(sessionIds).toContain(result.sessionId);
    }
  }, 30000);

  it("sessions beyond MAX_CONCURRENT_SESSIONS are trimmed oldest-first", async () => {
    const userId = await makeUser("batchc-trim@test.dev");
    const max = config.maxConcurrentSessions;
    const sessionIds: string[] = [];

    for (let i = 0; i < max + 2; i++) {
      const login = await loginUser(
        "batchc-trim@test.dev",
        PASSWORD,
        `dev-${i}`,
        "127.0.0.1",
      );
      sessionIds.push(login.sessionId);
    }

    const dbUser = await User.findById(userId).lean();
    const remaining = (dbUser!.activeSessions || []).map((s) => s.sessionId);
    expect(remaining).toHaveLength(max);
    expect(remaining).not.toContain(sessionIds[0]);
    expect(remaining).toContain(sessionIds[sessionIds.length - 1]);
  }, 30000);
});

describe("AUD-07 reset token single-use + changePassword clearing", () => {
  it("concurrent resetPassword calls with the same token: exactly one wins", async () => {
    const userId = await makeUser("batchc-reset-race@test.dev");
    const plain = "reset-token-race-1";
    await setResetToken(userId, plain);
    const before = await User.findById(userId).lean();
    expect(before!.tokenVersion ?? 0).toBe(0);

    const passwords = ["WinnerPass!1", "WinnerPass!2"];
    const results = await Promise.allSettled([
      resetPassword(plain, passwords[0], "127.0.0.1"),
      resetPassword(plain, passwords[1], "127.0.0.1"),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toMatchObject({
      code: "INVALID_RESET_TOKEN",
    });

    const winnerIndex = results.findIndex((r) => r.status === "fulfilled");
    const dbUser = await User.findById(userId).lean();
    expect(dbUser!.resetPasswordToken).toBeUndefined();
    expect(dbUser!.resetPasswordExpires).toBeUndefined();
    expect(dbUser!.tokenVersion).toBe(1);

    // The winning password works; the losing one does not.
    await expect(
      loginUser(
        "batchc-reset-race@test.dev",
        passwords[winnerIndex],
        "test-agent",
        "127.0.0.1",
      ),
    ).resolves.toBeDefined();
    await expect(
      loginUser(
        "batchc-reset-race@test.dev",
        passwords[1 - winnerIndex],
        "test-agent",
        "127.0.0.1",
      ),
    ).rejects.toMatchObject({ code: "INVALID_CREDENTIALS" });
  }, 30000);

  it("changePassword clears a pending reset token and bumps tokenVersion", async () => {
    const userId = await makeUser("batchc-changepw@test.dev");
    const plain = "reset-token-after-change";
    await setResetToken(userId, plain);

    await changePassword(userId, PASSWORD, "ChangedPass!1", "127.0.0.1");

    const dbUser = await User.findById(userId).lean();
    expect(dbUser!.resetPasswordToken).toBeUndefined();
    expect(dbUser!.resetPasswordExpires).toBeUndefined();
    expect(dbUser!.tokenVersion).toBe(1);

    await expect(
      resetPassword(plain, "WhateverPass!1", "127.0.0.1"),
    ).rejects.toMatchObject({ code: "INVALID_RESET_TOKEN" });
  }, 30000);
});

describe("AUD-36 token versioning", () => {
  it("login token carries tv=0 and passes middleware; manual no-tv token also passes at version 0", async () => {
    const userId = await makeUser("batchc-tv@test.dev");
    const login = await loginUser(
      "batchc-tv@test.dev",
      PASSWORD,
      "test-agent",
      "127.0.0.1",
    );

    const decoded = jwt.verify(
      login.accessToken,
      config.jwt.secret,
    ) as unknown as { tv?: number };
    expect(decoded.tv).toBe(0);
    expect((await runAuthenticate(login.accessToken)).nextCalled).toBe(true);

    const manual = jwt.sign(
      { userId, email: "batchc-tv@test.dev" },
      config.jwt.secret,
      { expiresIn: "15m" },
    );
    expect((await runAuthenticate(manual)).nextCalled).toBe(true);
  }, 30000);

  it("password change revokes outstanding access tokens; new tv=1 tokens pass, no-tv tokens fail", async () => {
    const userId = await makeUser("batchc-tv-change@test.dev");
    const login = await loginUser(
      "batchc-tv-change@test.dev",
      PASSWORD,
      "test-agent",
      "127.0.0.1",
    );

    await changePassword(userId, PASSWORD, "ChangedPass!1", "127.0.0.1");

    const oldRun = await runAuthenticate(login.accessToken);
    expect(oldRun.nextCalled).toBe(false);
    expect(oldRun.status).toBe(401);

    const relogin = await loginUser(
      "batchc-tv-change@test.dev",
      "ChangedPass!1",
      "test-agent",
      "127.0.0.1",
    );
    const decoded = jwt.verify(
      relogin.accessToken,
      config.jwt.secret,
    ) as unknown as { tv?: number };
    expect(decoded.tv).toBe(1);
    expect((await runAuthenticate(relogin.accessToken)).nextCalled).toBe(true);

    const manualNoTv = jwt.sign(
      { userId, email: "batchc-tv-change@test.dev" },
      config.jwt.secret,
      { expiresIn: "15m" },
    );
    expect((await runAuthenticate(manualNoTv)).nextCalled).toBe(false);

    const manualTv1 = jwt.sign(
      { userId, email: "batchc-tv-change@test.dev", tv: 1 },
      config.jwt.secret,
      { expiresIn: "15m" },
    );
    expect((await runAuthenticate(manualTv1)).nextCalled).toBe(true);
  }, 30000);

  it("password reset revokes outstanding access tokens; single logout does not bump tokenVersion", async () => {
    const userId = await makeUser("batchc-tv-reset@test.dev");
    const deviceA = await loginUser(
      "batchc-tv-reset@test.dev",
      PASSWORD,
      "dev-a",
      "10.0.0.1",
    );
    const deviceB = await loginUser(
      "batchc-tv-reset@test.dev",
      PASSWORD,
      "dev-b",
      "10.0.0.2",
    );

    // Single logout revokes only device A's session; device B's access
    // token keeps working (no tv bump).
    await logout(userId, deviceA.refreshToken);
    expect((await runAuthenticate(deviceB.accessToken)).nextCalled).toBe(true);
    expect((await User.findById(userId).lean())!.tokenVersion ?? 0).toBe(0);

    const plain = "reset-token-tv";
    await setResetToken(userId, plain);
    await resetPassword(plain, "ResetPass!1", "127.0.0.1");

    const afterReset = await runAuthenticate(deviceB.accessToken);
    expect(afterReset.nextCalled).toBe(false);
    expect(afterReset.status).toBe(401);
    expect((await User.findById(userId).lean())!.tokenVersion).toBe(1);
  }, 30000);
});

describe("AUD-09 refresh rotation CAS + grace", () => {
  it("parallel refreshes with the same token both succeed and do not revoke other sessions", async () => {
    const userId = await makeUser("batchc-refresh-parallel@test.dev");
    const login = await loginUser(
      "batchc-refresh-parallel@test.dev",
      PASSWORD,
      "dev-a",
      "10.0.0.1",
    );
    const other = await loginUser(
      "batchc-refresh-parallel@test.dev",
      PASSWORD,
      "dev-b",
      "10.0.0.2",
    );

    const results = await Promise.allSettled([
      refreshTokenService(login.refreshToken, "dev-a", "10.0.0.1"),
      refreshTokenService(login.refreshToken, "dev-a", "10.0.0.1"),
    ]);
    expect(results.every((r) => r.status === "fulfilled")).toBe(true);

    const dbUser = await User.findById(userId).lean();
    const sessionIds = (dbUser!.activeSessions || []).map((s) => s.sessionId);
    expect(sessionIds).toContain(login.sessionId);
    expect(sessionIds).toContain(other.sessionId);

    // Other device still refreshes fine.
    await expect(
      refreshTokenService(other.refreshToken, "dev-b", "10.0.0.2"),
    ).resolves.toBeDefined();
    expect(userId).toBeDefined();
  }, 30000);

  it("immediate replay of a just-rotated token succeeds within grace without revoking sessions", async () => {
    const userId = await makeUser("batchc-refresh-grace@test.dev");
    const login = await loginUser(
      "batchc-refresh-grace@test.dev",
      PASSWORD,
      "dev-a",
      "10.0.0.1",
    );

    const rotated = await refreshTokenService(
      login.refreshToken,
      "dev-a",
      "10.0.0.1",
    );
    expect(rotated.refreshToken).toBeDefined();

    // Parallel-tab retry still carrying the pre-rotation token.
    await expect(
      refreshTokenService(login.refreshToken, "dev-a", "10.0.0.1"),
    ).resolves.toBeDefined();

    const dbUser = await User.findById(userId).lean();
    expect((dbUser!.activeSessions || []).map((s) => s.sessionId)).toContain(
      login.sessionId,
    );
  }, 30000);

  it("replay beyond the grace window triggers reuse detection and revokes all sessions", async () => {
    const userId = await makeUser("batchc-refresh-stale@test.dev");
    const login = await loginUser(
      "batchc-refresh-stale@test.dev",
      PASSWORD,
      "dev-a",
      "10.0.0.1",
    );
    const other = await loginUser(
      "batchc-refresh-stale@test.dev",
      PASSWORD,
      "dev-b",
      "10.0.0.2",
    );

    await refreshTokenService(login.refreshToken, "dev-a", "10.0.0.1");
    await backdateRotation(userId, login.sessionId);

    await expect(
      refreshTokenService(login.refreshToken, "dev-a", "10.0.0.1"),
    ).rejects.toMatchObject({ code: "TOKEN_REUSE_DETECTED" });

    const dbUser = await User.findById(userId).lean();
    expect(dbUser!.activeSessions).toHaveLength(0);
    expect(other.sessionId).toBeDefined();
  }, 30000);
});

describe("AUD-41 /auth/me allowlist", () => {
  it("returns profile fields only - no token hashes or lockout internals", async () => {
    const userId = await makeUser("batchc-me@test.dev");
    await User.findByIdAndUpdate(userId, {
      resetPasswordToken: sha256("some-reset-token"),
      resetPasswordExpires: new Date(Date.now() + 60000),
      emailVerificationToken: sha256("some-verify-token"),
      emailVerificationExpires: new Date(Date.now() + 60000),
      loginAttempts: 3,
      lockUntil: new Date(Date.now() + 60000),
      lastFailedLogin: new Date(),
    });

    const res = mockRes();
    const req = {
      user: { userId, email: "batchc-me@test.dev" },
    } as unknown as Request;
    await getMe(req, res as unknown as Response);

    expect(res.statusCode).toBe(200);
    const user = (res.body as { data: { user: Record<string, unknown> } }).data
      .user;
    expect(user.email).toBe("batchc-me@test.dev");
    expect(user.firstName).toBeDefined();
    for (const sensitive of [
      "passwordHash",
      "activeSessions",
      "resetPasswordToken",
      "resetPasswordExpires",
      "emailVerificationToken",
      "emailVerificationExpires",
      "loginAttempts",
      "lockUntil",
      "lastFailedLogin",
      "tokenVersion",
    ]) {
      expect(user[sensitive]).toBeUndefined();
    }
  }, 30000);
});

describe("AUD-37 email failure surfacing", () => {
  it("requestPasswordReset returns false and error-logs when the send fails, true on success", async () => {
    await makeUser("batchc-mail@test.dev");
    const errSpy = vi
      .spyOn(logger, "error")
      .mockImplementation(() => undefined as never);
    try {
      mailControl.resetResult = false;
      await expect(
        requestPasswordReset("batchc-mail@test.dev", "127.0.0.1"),
      ).resolves.toBe(false);
      expect(errSpy).toHaveBeenCalled();

      errSpy.mockClear();
      mailControl.resetResult = true;
      await expect(
        requestPasswordReset("batchc-mail@test.dev", "127.0.0.1"),
      ).resolves.toBe(true);
    } finally {
      errSpy.mockRestore();
    }
  }, 30000);

  it("register still returns 201 but error-logs when the verification email fails", async () => {
    mailControl.verifyResult = false;
    const errSpy = vi
      .spyOn(logger, "error")
      .mockImplementation(() => undefined as never);
    try {
      const res = mockRes();
      const req = {
        body: {
          email: "batchc-mail-register@test.dev",
          password: PASSWORD,
          firstName: "Batch",
          lastName: "C",
        },
      } as unknown as Request;
      await registerHandler(req, res as unknown as Response);
      expect(res.statusCode).toBe(201);
      expect((res.body as { success: boolean }).success).toBe(true);
      expect(errSpy).toHaveBeenCalled();
    } finally {
      errSpy.mockRestore();
    }
  }, 30000);

  it("resend-verification keeps the generic success response but error-logs a failed send", async () => {
    await makeUser("batchc-mail-resend@test.dev", { verified: false });
    mailControl.verifyResult = false;
    const errSpy = vi
      .spyOn(logger, "error")
      .mockImplementation(() => undefined as never);
    try {
      const res = mockRes();
      const req = {
        body: { email: "batchc-mail-resend@test.dev" },
      } as unknown as Request;
      await resendVerification(req, res as unknown as Response);
      expect((res.body as { success: boolean }).success).toBe(true);
      expect(errSpy).toHaveBeenCalled();
    } finally {
      errSpy.mockRestore();
    }
  }, 30000);
});
