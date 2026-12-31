import { createHmac, timingSafeEqual } from "crypto";
import { google } from "googleapis";
import { config, isGoogleConfigured } from "../config/index.js";
import { GoogleConnection } from "../models/GoogleConnection.model.js";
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

const STATE_TTL_MS = 10 * 60 * 1000;

function sign(payload: string): string {
  return createHmac("sha256", config.jwt.secret)
    .update(payload)
    .digest("base64url");
}

export function signState(userId: string): string {
  const payload = Buffer.from(
    JSON.stringify({ uid: userId, exp: Date.now() + STATE_TTL_MS }),
    "utf8",
  ).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

export function verifyState(state: string): string {
  const dot = state.lastIndexOf(".");
  if (dot <= 0) throw new InvalidGoogleStateError();
  const payload = state.slice(0, dot);
  const given = Buffer.from(state.slice(dot + 1), "base64url");
  const expected = Buffer.from(sign(payload), "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    throw new InvalidGoogleStateError();
  }
  let parsed: { uid?: unknown; exp?: unknown };
  try {
    parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    throw new InvalidGoogleStateError();
  }
  if (
    typeof parsed.uid !== "string" ||
    typeof parsed.exp !== "number" ||
    parsed.exp < Date.now()
  ) {
    throw new InvalidGoogleStateError();
  }
  return parsed.uid;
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
    state: signState(userId),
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
  const stateUserId = verifyState(state);
  if (stateUserId !== userId) throw new InvalidGoogleStateError();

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
  const client = createOAuth2Client();
  const refreshToken = decryptRefreshToken(conn.encryptedRefreshToken);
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
      client.setCredentials({
        refresh_token: decryptRefreshToken(conn.encryptedRefreshToken),
      });
      await client.revokeToken(decryptRefreshToken(conn.encryptedRefreshToken));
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
