/**
 * AUD-40 config hardening (audit 2026-12-31, Batch D slice 3):
 * BCRYPT_ROUNDS range validation at boot, and production requirements
 * for CORS_ORIGIN (explicit https, no localhost/wildcard) and
 * PUBLIC_API_URL (required https - mail tracking links must not fall
 * back to http://localhost in production).
 *
 * validateConfig reads the live `config` object (same mutation pattern
 * as admin-auth-hardening.test.ts); every case restores the originals.
 */
import { describe, it, expect, afterEach } from "vitest";
import { config, validateConfig } from "../config/index.js";

process.env.NODE_ENV = "test";

const mutable = config as unknown as Record<string, unknown>;

const KEYS = [
  "nodeEnv",
  "bcryptRounds",
  "corsOrigin",
  "publicApiUrl",
  "openaiApiKey",
  "geminiApiKey",
  "nvidiaNimApiKey",
  "nvidiaNimBaseUrl",
] as const;

let saved: Record<string, unknown> = {};

function snapshot(): void {
  saved = {};
  for (const key of KEYS) saved[key] = mutable[key];
}

function restore(): void {
  for (const key of KEYS) mutable[key] = saved[key];
}

function setProductionValid(): void {
  mutable.nodeEnv = "production";
  mutable.corsOrigin = ["https://app.example.com"];
  mutable.publicApiUrl = "https://api.example.com";
  mutable.openaiApiKey = "fake-test-ai-key";
  mutable.geminiApiKey = "";
  mutable.nvidiaNimApiKey = "";
  mutable.nvidiaNimBaseUrl = "";
}

describe("AUD-40 config hardening", () => {
  afterEach(() => {
    if (Object.keys(saved).length > 0) restore();
  });

  it("boots with a valid BCRYPT_ROUNDS and rejects out-of-range / NaN values", () => {
    snapshot();
    mutable.nodeEnv = "test";
    mutable.publicApiUrl = "";
    mutable.bcryptRounds = 12;
    expect(() => validateConfig()).not.toThrow();

    for (const bad of [3, 16, 0, -1, Number.NaN, 12.5]) {
      mutable.bcryptRounds = bad;
      expect(() => validateConfig()).toThrow(/BCRYPT_ROUNDS/);
    }
    // Range boundaries are accepted.
    mutable.bcryptRounds = 4;
    expect(() => validateConfig()).not.toThrow();
    mutable.bcryptRounds = 15;
    expect(() => validateConfig()).not.toThrow();
  });

  it("production boots with explicit https CORS_ORIGIN + PUBLIC_API_URL + AI key", () => {
    snapshot();
    setProductionValid();
    expect(() => validateConfig()).not.toThrow();
  });

  it("production rejects the localhost CORS fallback and wildcards", () => {
    snapshot();
    setProductionValid();
    mutable.corsOrigin = ["http://localhost:5173"];
    expect(() => validateConfig()).toThrow(/CORS_ORIGIN/);

    mutable.corsOrigin = ["https://localhost:5173"];
    expect(() => validateConfig()).toThrow(/CORS_ORIGIN/);

    mutable.corsOrigin = ["*"];
    expect(() => validateConfig()).toThrow(/CORS_ORIGIN/);

    mutable.corsOrigin = ["http://app.example.com"];
    expect(() => validateConfig()).toThrow(/CORS_ORIGIN/);

    mutable.corsOrigin = [];
    expect(() => validateConfig()).toThrow(/CORS_ORIGIN/);
  });

  it("production requires an https PUBLIC_API_URL (no localhost mail fallback)", () => {
    snapshot();
    setProductionValid();
    mutable.publicApiUrl = "";
    expect(() => validateConfig()).toThrow(/PUBLIC_API_URL/);

    mutable.publicApiUrl = "http://api.example.com";
    expect(() => validateConfig()).toThrow(/PUBLIC_API_URL/);

    mutable.publicApiUrl = "not a url";
    expect(() => validateConfig()).toThrow(/PUBLIC_API_URL/);
  });

  it("non-production still rejects a malformed PUBLIC_API_URL when set", () => {
    snapshot();
    mutable.nodeEnv = "test";
    mutable.publicApiUrl = "not a url";
    expect(() => validateConfig()).toThrow(/PUBLIC_API_URL/);

    mutable.publicApiUrl = "http://localhost:5000";
    expect(() => validateConfig()).not.toThrow();
  });
});
