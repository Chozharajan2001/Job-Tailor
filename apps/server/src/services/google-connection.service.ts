import { createHash, createHmac, randomBytes, timingSafeEqual } from "crypto";
import { google } from "googleapis";
import { config, isGoogleConfigured } from "../config/index.js";
import { GoogleConnection } from "../models/GoogleConnection.model.js";
import { GoogleOAuthState } from "../models/GoogleOAuthState.model.js";
import {
  decryptRefreshToken,
  encryptRefreshToken,
} from "./google-crypto.service.js";

/**
 * Google OAuth connection lifecycle (#23, ADR 0005 option B).
 *
 * One connection per user, server-side authorization-code flow,
 * minimum scopes requested incrementally (drive.file now; Gmail
 * scopes join later under #15 without re-reviewing this bundle).
 * Refresh tokens are stored AES-256-GCM encrypted; access tokens are
 * minted per use and never persisted. Revocation (including the
 * testing-mode 7-day refresh-token expiry) surfaces as the
 * "disconnected" state, never as silent retry storms.
 *
 * AUD-33 residual (documented, accepted): one connection = one
 * refresh token = every scope the user consented to. Google grants
 * are all-or-nothing per connection and access tokens cannot be
 * down-scoped server-side, so an access token handed to the browser
 * (Picker, see controllers/google.controller.ts pickerToken) for a
 * Gmail-connected user also carries the Gmail scopes until it expires
 * (~1h). Real per-feature isolation would need separate per-feature
 * connections/refresh tokens - a future ADR, deliberately not
 * attempted here (no separate OAuth grants are minted).
 */
export const DRIVE_FILE_SCOPE = "https://www.googleapis.com/auth/drive.file";

/** JobPilot Gmail scopes (#15, ADR 0005 incremental authorization). */
export const GMAIL_SCOPES = [
  "https://www.googleapis.com/auth/gmail.compose",
  "https://www.googleapis.com/auth/gmail.send",
  "https://www.googleapis.com/auth/gmail.readonly",
];

export type GoogleConnectFeature = "drive" | "gmail";

export class GoogleNotConfiguredError extends Error {
  readonly code = "GOOGLE_NOT_CONFIGURED";
  constructor() {
    super(
      "Google integration is not configured on the server (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET / GOOGLE_TOKEN_ENCRYPTION_KEY).",
    );
    this.name = "GoogleNotConfiguredError";
  }
}

export class GoogleDisconnectedError extends Error {
  readonly code = "GOOGLE_DISCONNECTED";
  constructor(
    message = "Google connection is disconnected. Reconnect Google to continue.",
  ) {
    super(message);
    this.name = "GoogleDisconnectedError";
  }
}

export class InvalidGoogleStateError extends Error {
  readonly code = "GOOGLE_INVALID_STATE";
  constructor() {
    super(
      "Invalid or expired Google connect state. Please try connecting again.",
    );
    this.name = "InvalidGoogleStateError";
  }
}

export function assertGoogleConfigured(): void {
  if (!isGoogleConfigured()) throw new GoogleNotConfiguredError();
}

/** Client type derived from googleapis itself (it bundles its own auth-library copy). */
export type GoogleOAuth2Client = InstanceType<typeof google.auth.OAuth2>;

export function createOAuth2Client(): GoogleOAuth2Client {
  assertGoogleConfigured();
  return new google.auth.OAuth2(
    config.google.clientId,
    config.google.clientSecret,
    config.google.redirectUri,
  );
}

// --- Signed state (binds the callback to the initiating user) ------
//
// AUD-33 hardening: purpose-bound signing, a feature claim, and
// single-use consumption.
// - Purpose-bound: state is HMACed with a key DERIVED from JWT_SECRET
//   via HMAC over a purpose label - never JWT_SECRET directly - and
//   the payload carries the purpose string. Signatures minted for any
//   other purpose (or with the raw JWT secret, as pre-AUD-33 states
//   were) do not verify here, and vice versa. Pre-change states (10-min
//   window) simply stop verifying; users reconnect.
// - Feature claim: `feat` records which connect flow ("drive" |
//   "gmail") initiated the handshake, so a state issued for one flow
//   cannot be silently reinterpreted as the other; the consumed-nonce
//   record persists it for audit.
// - Single-use: the payload carries a random nonce. Issuance stays
//   stateless/synchronous (signState/buildAuthUrl keep their sync
//   signatures), and exchangeCode - the only place a state is redeemed
//   - atomically consumes the nonce hash in GoogleOAuthState (unique
//   index, TTL at the state's 10-minute expiry). A replayed callback
//   (same state+code) fails the second redemption even though the
//   signature is still valid. Consumption happens BEFORE the code
//   exchange, so failed exchanges burn the state too (auth codes are
//   single-use as well).
const STATE_TTL_MS = 10 * 60 * 1000;
const GOOGLE_STATE_PURPOSE = "jobtailor:google-oauth-state:v1";
const GOOGLE_STATE_FEATURES: readonly GoogleConnectFeature[] = [
  "drive",
  "gmail",
];

/**
 * Purpose-derived HMAC key for Google OAuth state (AUD-33). Exported
 * for tests that need to craft correctly-signed expired states.
 */
export function deriveGoogleStateKey(): Buffer {
  return createHmac("sha256", config.jwt.secret)
    .update(GOOGLE_STATE_PURPOSE)
    .digest();
}

function signStatePayload(payload: string): string {
  return createHmac("sha256", deriveGoogleStateKey())
    .update(payload)
    .digest("base64url");
}

export interface GoogleStateClaims {
  userId: string;
  feature: GoogleConnectFeature;
  nonce: string;
  expiresAtMs: number;
}

export function signState(
  userId: string,
  feature: GoogleConnectFeature = "drive",
): string {
  const feat: GoogleConnectFeature = feature === "gmail" ? "gmail" : "drive";
  const now = Date.now();
  const payload = Buffer.from(
    JSON.stringify({
      v: 1,
      purpose: GOOGLE_STATE_PURPOSE,
      uid: userId,
      feat,
      nonce: randomBytes(16).toString("base64url"),
      iat: now,
      exp: now + STATE_TTL_MS,
    }),
    "utf8",
  ).toString("base64url");
  return `${payload}.${signStatePayload(payload)}`;
}

export function verifyStateClaims(state: string): GoogleStateClaims {
  const dot = state.lastIndexOf(".");
  if (dot <= 0) throw new InvalidGoogleStateError();
  const payload = state.slice(0, dot);
  const given = Buffer.from(state.slice(dot + 1), "base64url");
  const expected = Buffer.from(signStatePayload(payload), "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    throw new InvalidGoogleStateError();
  }
  let parsed: {
    v?: unknown;
    purpose?: unknown;
    uid?: unknown;
    feat?: unknown;
    nonce?: unknown;
    iat?: unknown;
    exp?: unknown;
  };
  try {
    parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    throw new InvalidGoogleStateError();
  }
  if (
    parsed.v !== 1 ||
    parsed.purpose !== GOOGLE_STATE_PURPOSE ||
    typeof parsed.uid !== "string" ||
    parsed.uid.length === 0 ||
    typeof parsed.feat !== "string" ||
    !(GOOGLE_STATE_FEATURES as readonly string[]).includes(parsed.feat) ||
    typeof parsed.nonce !== "string" ||
    parsed.nonce.length < 16 ||
    typeof parsed.exp !== "number" ||
    parsed.exp < Date.now() ||
    (parsed.iat !== undefined &&
      (typeof parsed.iat !== "number" || parsed.iat > parsed.exp))
  ) {
    throw new InvalidGoogleStateError();
  }
  return {
    userId: parsed.uid,
    feature: parsed.feat as GoogleConnectFeature,
    nonce: parsed.nonce,
    expiresAtMs: parsed.exp,
  };
}

/** Stateless validation only (signature + expiry + claims). Redemption
 * (single-use) happens in exchangeCode via consumeStateNonce. */
export function verifyState(state: string): string {
  return verifyStateClaims(state).userId;
}

/**
 * Atomically burn a state's nonce. The upsert returns the pre-existing
 * document when the nonce was already consumed (or null when this call
 * just inserted it); a duplicate-key race between concurrent redemptions
 * surfaces as E11000 and is mapped to the same invalid-state error.
 */
async function consumeStateNonce(claims: GoogleStateClaims): Promise<void> {
  const nonceHash = createHash("sha256").update(claims.nonce).digest("hex");
  let existing: unknown;
  try {
    existing = await GoogleOAuthState.findOneAndUpdate(
      { nonceHash },
      {
        $setOnInsert: {
          nonceHash,
          userId: claims.userId,
          feature: claims.feature,
          expiresAt: new Date(claims.expiresAtMs),
        },
      },
      { upsert: true, returnDocument: "before", setDefaultsOnInsert: true },
    ).exec();
  } catch (err) {
    if ((err as { code?: unknown } | null)?.code === 11000) {
      throw new InvalidGoogleStateError();
    }
    throw err;
  }
  if (existing) throw new InvalidGoogleStateError();
}

// --- Flow -------------------------------------------------------------

export function buildAuthUrl(
  userId: string,
  feature: GoogleConnectFeature = "drive",
): string {
  const client = createOAuth2Client();
  const gmail = feature === "gmail";
  return client.generateAuthUrl({
    access_type: "offline",
    prompt: "consent",
    // Gmail builds retain the drive.file grant via incremental auth;
    // Drive-only connects stay minimal (ADR 0005).
    scope: gmail ? [DRIVE_FILE_SCOPE, ...GMAIL_SCOPES] : [DRIVE_FILE_SCOPE],
    include_granted_scopes: gmail,
    state: signState(userId, feature),
  });
}

export interface GoogleStatusSummary {
  configured: boolean;
  connected: boolean;
  status: "connected" | "disconnected" | "never_connected";
  scopes: string[];
  connectedAt: Date | null;
}

export async function getGoogleStatus(
  userId: string,
): Promise<GoogleStatusSummary> {
  if (!isGoogleConfigured()) {
    return {
      configured: false,
      connected: false,
      status: "never_connected",
      scopes: [],
      connectedAt: null,
    };
  }
  const conn = await GoogleConnection.findOne({ userId }).lean().exec();
  if (!conn) {
    return {
      configured: true,
      connected: false,
      status: "never_connected",
      scopes: [],
      connectedAt: null,
    };
  }
  return {
    configured: true,
    connected: conn.status === "connected",
    status: conn.status,
    scopes: conn.scopes ?? [],
    connectedAt: conn.connectedAt ?? null,
  };
}

export async function exchangeCode(
  userId: string,
  code: string,
  state: string,
): Promise<GoogleStatusSummary> {
  assertGoogleConfigured();
  const claims = verifyStateClaims(state);
  if (claims.userId !== userId) throw new InvalidGoogleStateError();
  // AUD-33: burn the nonce before touching Google so a replayed
  // callback can never redeem the same state twice.
  await consumeStateNonce(claims);

  const client = createOAuth2Client();
  const { tokens } = await client.getToken(code);
  if (!tokens.refresh_token) {
    throw new GoogleDisconnectedError(
      "Google did not return a refresh token. Disconnect and reconnect to grant offline access.",
    );
  }
  const scopes =
    typeof tokens.scope === "string" && tokens.scope
      ? tokens.scope.split(" ").filter(Boolean)
      : [DRIVE_FILE_SCOPE];

  await GoogleConnection.findOneAndUpdate(
    { userId },
    {
      $set: {
        provider: "google",
        encryptedRefreshToken: encryptRefreshToken(tokens.refresh_token),
        scopes,
        status: "connected",
        connectedAt: new Date(),
        lastRefreshAt: new Date(),
      },
    },
    { upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
  ).exec();

  return getGoogleStatus(userId);
}

function isInvalidGrant(err: unknown): boolean {
  const e = err as {
    message?: string;
    code?: string | number;
    response?: { data?: { error?: string } };
  } | null;
  return (
    e?.response?.data?.error === "invalid_grant" ||
    e?.code === "invalid_grant" ||
    (typeof e?.message === "string" && e.message.includes("invalid_grant"))
  );
}

/**
 * Mint a fresh access token from the stored refresh token. A rotated
 * refresh token (when Google returns one) is re-encrypted and stored.
 * invalid_grant flips the connection to "disconnected" and throws
 * GoogleDisconnectedError - callers must not retry-loop on it.
 */
export async function getAccessToken(userId: string): Promise<string> {
  assertGoogleConfigured();
  const conn = await GoogleConnection.findOne({ userId }).exec();
  if (!conn || conn.status !== "connected" || !conn.encryptedRefreshToken) {
    throw new GoogleDisconnectedError();
  }
  // AUD-34: decryption happens HERE, inside the disconnected mapping.
  // A malformed/undecryptable stored token (encryption-key rotation,
  // corruption) must surface as GoogleDisconnectedError (409) with the
  // row flipped to "disconnected" - like invalid_grant below - never
  // as an unhandled 500 from every Google endpoint.
  let refreshToken: string;
  try {
    refreshToken = conn.encryptedRefreshToken
      ? decryptRefreshToken(conn.encryptedRefreshToken)
      : "";
  } catch {
    await GoogleConnection.updateOne(
      { userId },
      { $set: { status: "disconnected" } },
    ).exec();
    throw new GoogleDisconnectedError();
  }
  if (!refreshToken) {
    await GoogleConnection.updateOne(
      { userId },
      { $set: { status: "disconnected" } },
    ).exec();
    throw new GoogleDisconnectedError();
  }
  const client = createOAuth2Client();
  client.setCredentials({ refresh_token: refreshToken });
  try {
    const { token } = await client.getAccessToken();
    if (!token) throw new Error("Google returned no access token.");
    const rotated = client.credentials.refresh_token;
    const updates: Record<string, unknown> = {
      status: "connected",
      lastRefreshAt: new Date(),
    };
    if (rotated && rotated !== refreshToken) {
      updates.encryptedRefreshToken = encryptRefreshToken(rotated);
    }
    await GoogleConnection.updateOne({ userId }, { $set: updates }).exec();
    return token;
  } catch (err) {
    if (err instanceof GoogleDisconnectedError) throw err;
    if (isInvalidGrant(err)) {
      await GoogleConnection.updateOne(
        { userId },
        { $set: { status: "disconnected" } },
      ).exec();
      throw new GoogleDisconnectedError();
    }
    throw err;
  }
}

/** Authenticated OAuth2 client for Drive calls (access token minted). */
export async function getAuthedClient(
  userId: string,
): Promise<GoogleOAuth2Client> {
  const accessToken = await getAccessToken(userId);
  const client = createOAuth2Client();
  client.setCredentials({ access_token: accessToken });
  return client;
}

/**
 * Disconnect: revoke at Google first (best effort - a network failure
 * must not trap the user in a connected state), then clear the stored
 * token locally. History of the connection row remains, inert.
 */
export async function disconnectGoogle(userId: string): Promise<void> {
  const conn = await GoogleConnection.findOne({ userId }).exec();
  if (!conn) return;
  if (conn.encryptedRefreshToken && isGoogleConfigured()) {
    try {
      const client = createOAuth2Client();
      // Single decrypt: a corrupt envelope throws into the catch below
      // and local clearing still proceeds (AUD-34).
      const refreshToken = decryptRefreshToken(conn.encryptedRefreshToken);
      client.setCredentials({ refresh_token: refreshToken });
      await client.revokeToken(refreshToken);
    } catch {
      // Best effort: local clearing below is the security boundary.
    }
  }
  await GoogleConnection.updateOne(
    { userId },
    {
      $set: {
        status: "disconnected",
        encryptedRefreshToken: "",
        scopes: [],
      },
    },
  ).exec();
}
