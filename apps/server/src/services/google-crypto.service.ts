import { createCipheriv, createDecipheriv, randomBytes } from "crypto";
import { config, decodeGoogleEncryptionKey } from "../config/index.js";

/**
 * AES-256-GCM envelope encryption for stored Google refresh tokens
 * (#23, ADR 0005). Format: base64(iv).base64(tag).base64(ciphertext)
 * with a fresh 12-byte IV per encryption, so re-encryption due to a
 * rotated refresh token never reuses an IV under the same key.
 * The key itself lives only in GOOGLE_TOKEN_ENCRYPTION_KEY (env) and
 * is never written to the database or logs.
 */
function encryptionKey(): Buffer {
  const key = decodeGoogleEncryptionKey(config.google.tokenEncryptionKey);
  if (!key) {
    throw new Error(
      "GOOGLE_TOKEN_ENCRYPTION_KEY is not configured (see ADR 0005).",
    );
  }
  return key;
}

export function encryptRefreshToken(plaintext: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const ciphertext = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return [
    iv.toString("base64"),
    tag.toString("base64"),
    ciphertext.toString("base64"),
  ].join(".");
}

export function decryptRefreshToken(envelope: string): string {
  const parts = envelope.split(".");
  if (parts.length !== 3) {
    throw new Error("Malformed encrypted refresh token envelope.");
  }
  const [ivB64, tagB64, dataB64] = parts;
  const decipher = createDecipheriv(
    "aes-256-gcm",
    encryptionKey(),
    Buffer.from(ivB64, "base64"),
  );
  decipher.setAuthTag(Buffer.from(tagB64, "base64"));
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(dataB64, "base64")),
    decipher.final(),
  ]);
  return plaintext.toString("utf8");
}
