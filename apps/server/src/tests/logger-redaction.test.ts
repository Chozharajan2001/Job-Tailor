import { describe, it, expect, vi } from "vitest";
import { Writable } from "node:stream";
import pino from "pino";
import { REDACT_PATHS } from "../utils/logger.js";
import {
  isEmailConfigured,
  sendPasswordResetEmail,
  sendVerificationEmail,
} from "../services/email.service.js";

process.env.NODE_ENV = "test";

/**
 * Behavior test for the redaction config (finding H1, 2026-09-27):
 * pino-http's default serializer copies the full header object onto every
 * request line, so an unredacted x-api-key / x-admin-key would persist
 * long-lived bearer secrets in logs. We construct a throwaway pino with the
 * SAME exported paths against an in-memory sink — deterministic, no stdout
 * capture, no transport workers.
 */
function captureSink() {
  const chunks: string[] = [];
  const sink = new Writable({
    write(chunk, _enc, cb) {
      chunks.push(String(chunk));
      cb();
    },
  });
  return { sink, out: () => chunks.join("") };
}

describe("logger redaction (H1)", () => {
  it("redacts x-api-key and x-admin-key from serialized request headers", () => {
    const { sink, out } = captureSink();
    const log = pino(
      { redact: { paths: REDACT_PATHS, censor: "[REDACTED]" }, level: "info" },
      sink,
    );
    const rawKey = `jtk_${"a".repeat(40)}`;
    const adminKey = "super-admin-secret-value-0123456789abcdef";

    log.info(
      {
        req: {
          method: "POST",
          url: "/api/v1/applications/from-extension",
          headers: {
            "x-api-key": rawKey,
            "x-admin-key": adminKey,
            authorization: "Bearer accesstoken.value",
            cookie: "refresh=secret",
            "user-agent": "Mozilla/5.0",
          },
        },
      },
      "request completed",
    );

    const line = out();
    expect(line).not.toContain(rawKey);
    expect(line).not.toContain(adminKey);
    expect(line).not.toContain("accesstoken.value");
    // Non-sensitive headers still flow through — redaction is targeted, not blanket.
    expect(line).toContain("Mozilla/5.0");
    expect(line.match(/\[REDACTED\]/g)!.length).toBeGreaterThanOrEqual(4);
  });

  it("redacts body token fields at pino-http depths (AUD-23)", () => {
    const { sink, out } = captureSink();
    const log = pino(
      { redact: { paths: REDACT_PATHS, censor: "[REDACTED]" }, level: "info" },
      sink,
    );
    // Fake values only - these strings must never survive into a log line.
    const fakes = {
      token: "fake-body-token-value-001",
      accessToken: "fake-access-token-value-002",
      refreshToken: "fake-refresh-token-value-003",
      resetToken: "fake-reset-token-value-004",
      verificationToken: "fake-verification-token-value-005",
      password: "fake-password-value-006",
      topToken: "fake-top-level-token-007",
      deepToken: "fake-deep-nested-token-008",
    };

    log.info(
      {
        req: {
          method: "POST",
          url: "/api/v1/auth/reset-password",
          body: {
            email: "person@example.test",
            token: fakes.token,
            accessToken: fakes.accessToken,
            refreshToken: fakes.refreshToken,
            resetToken: fakes.resetToken,
            verificationToken: fakes.verificationToken,
            password: fakes.password,
          },
        },
        token: fakes.topToken,
        err: { response: { data: { token: fakes.deepToken } } },
      },
      "request completed",
    );

    const line = out();
    for (const fake of Object.values(fakes)) {
      expect(line).not.toContain(fake);
    }
    // Non-sensitive fields still flow through.
    expect(line).toContain("person@example.test");
    expect(line.match(/\[REDACTED\]/g)!.length).toBeGreaterThanOrEqual(8);
  });

  it("email service never logs token-bearing URLs when SMTP is unconfigured (AUD-23)", async () => {
    // Behavioral oracle only when no transporter exists; with SMTP
    // configured the send path would legitimately attempt delivery.
    if (isEmailConfigured()) return;
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const warnSpy = vi
      .spyOn(console, "warn")
      .mockImplementation(() => undefined);
    const errorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    try {
      const fakeResetUrl =
        "https://app.example.test/reset-password?token=fake-reset-token-value";
      const fakeVerifyUrl =
        "https://app.example.test/verify-email?token=fake-verify-token-value";
      const expiresAt = new Date(Date.now() + 60 * 60 * 1000);
      await expect(
        sendPasswordResetEmail("person@example.test", fakeResetUrl, expiresAt),
      ).resolves.toBe(false);
      await expect(
        sendVerificationEmail("person@example.test", fakeVerifyUrl, expiresAt),
      ).resolves.toBe(false);

      const consoleOutput = [
        ...logSpy.mock.calls,
        ...warnSpy.mock.calls,
        ...errorSpy.mock.calls,
      ]
        .flat()
        .map((arg) => String(arg))
        .join(" ");
      expect(consoleOutput).not.toContain("fake-reset-token-value");
      expect(consoleOutput).not.toContain("fake-verify-token-value");
      expect(consoleOutput).not.toContain("reset-password?token=");
      expect(consoleOutput).not.toContain("verify-email?token=");
      // No console.* path remains for these flows at all.
      expect(logSpy).not.toHaveBeenCalled();
      expect(warnSpy).not.toHaveBeenCalled();
      expect(errorSpy).not.toHaveBeenCalled();
    } finally {
      logSpy.mockRestore();
      warnSpy.mockRestore();
      errorSpy.mockRestore();
    }
  });
});
