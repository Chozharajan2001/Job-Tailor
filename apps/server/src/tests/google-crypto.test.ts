import { describe, it, expect, vi } from "vitest";

vi.hoisted(() => {
  process.env.GOOGLE_TOKEN_ENCRYPTION_KEY = "aa".repeat(32);
  process.env.JWT_SECRET = "bb".repeat(32);
  process.env.GOOGLE_CLIENT_ID = "test-client-id";
  process.env.GOOGLE_CLIENT_SECRET = "test-client-secret";
});

import {
  decodeGoogleEncryptionKey,
  isGoogleConfigured,
} from "../config/index.js";
import {
  decryptRefreshToken,
  encryptRefreshToken,
} from "../services/google-crypto.service.js";

describe("google token crypto (#23)", () => {
  it("round-trips a refresh token through the AES-256-GCM envelope", () => {
    const envelope = encryptRefreshToken("refresh-token-value-123");
    expect(envelope).not.toContain("refresh-token-value-123");
    expect(envelope.split(".")).toHaveLength(3);
    expect(decryptRefreshToken(envelope)).toBe("refresh-token-value-123");
  });

  it("uses a fresh IV per encryption (same plaintext, different envelopes)", () => {
    const a = encryptRefreshToken("same");
    const b = encryptRefreshToken("same");
    expect(a).not.toBe(b);
    expect(decryptRefreshToken(a)).toBe("same");
    expect(decryptRefreshToken(b)).toBe("same");
  });

  it("rejects tampered envelopes", () => {
    const envelope = encryptRefreshToken("secret");
    const [iv, tag, data] = envelope.split(".");
    expect(() =>
      decryptRefreshToken(`${iv}.${tag}.${data.slice(0, -4)}AAAA`),
    ).toThrow();
    expect(() => decryptRefreshToken("not-an-envelope")).toThrow();
    expect(() => decryptRefreshToken(`${iv}.${tag}`)).toThrow();
  });

  it("decodes hex and base64 32-byte keys, rejects anything else", () => {
    expect(decodeGoogleEncryptionKey("aa".repeat(32))?.length).toBe(32);
    const b64 = Buffer.alloc(32, 7).toString("base64");
    expect(decodeGoogleEncryptionKey(b64)?.length).toBe(32);
    expect(decodeGoogleEncryptionKey("too-short")).toBeNull();
    expect(decodeGoogleEncryptionKey("")).toBeNull();
    expect(decodeGoogleEncryptionKey("zz".repeat(32))).toBeNull();
  });

  it("reports the Google feature configured when env values are present", () => {
    expect(isGoogleConfigured()).toBe(true);
  });
});
