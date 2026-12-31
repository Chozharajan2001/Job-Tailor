import {
  describe,
  it,
  expect,
  beforeAll,
  afterAll,
  beforeEach,
  vi,
} from "vitest";
import { createHmac } from "crypto";
import bcrypt from "bcryptjs";
import { connectTestDb, disconnectTestDb } from "./helpers/test-db.js";
import { User } from "../models/User.model.js";
import { GoogleConnection } from "../models/GoogleConnection.model.js";
import {
  decryptRefreshToken,
  encryptRefreshToken,
} from "../services/google-crypto.service.js";

const fake = vi.hoisted(() => ({
  grantError: false,
  rotateTo: null as string | null,
  revoked: [] as string[],
  codeCalls: 0,
  accessCalls: 0,
}));

vi.hoisted(() => {
  process.env.GOOGLE_TOKEN_ENCRYPTION_KEY = "aa".repeat(32);
  process.env.JWT_SECRET = "bb".repeat(32);
  process.env.GOOGLE_CLIENT_ID = "test-client-id";
  process.env.GOOGLE_CLIENT_SECRET = "test-client-secret";
});

vi.mock("googleapis", () => {
  class FakeOAuth2 {
    credentials: Record<string, string> = {};
    constructor(..._args: unknown[]) {}
    generateAuthUrl(opts: { scope: string[]; state: string }) {
      return `https://auth.example/consent?scope=${encodeURIComponent(opts.scope.join(" "))}&state=${opts.state}`;
    }
    async getToken(_code: string) {
      fake.codeCalls += 1;
      return {
        tokens: {
          refresh_token: "rt-initial",
          access_token: "at-code",
          scope: "https://www.googleapis.com/auth/drive.file",
        },
      };
    }
    setCredentials(creds: Record<string, string>) {
      this.credentials = { ...this.credentials, ...creds };
    }
    async getAccessToken() {
      fake.accessCalls += 1;
      if (fake.grantError) {
        const err = new Error("invalid_grant") as Error & {
          response?: { data: { error: string } };
        };
        err.response = { data: { error: "invalid_grant" } };
        throw err;
      }
      if (fake.rotateTo) this.credentials.refresh_token = fake.rotateTo;
      return { token: "at-fresh" };
    }
    async revokeToken(token: string) {
      fake.revoked.push(token);
      return {};
    }
  }
  return {
    google: {
      auth: { OAuth2: FakeOAuth2 },
      drive: () => ({}),
    },
  };
});

import {
  buildAuthUrl,
  disconnectGoogle,
  exchangeCode,
  getAccessToken,
  getGoogleStatus,
  signState,
  verifyState,
  verifyStateClaims,
  deriveGoogleStateKey,
  GoogleDisconnectedError,
  InvalidGoogleStateError,
  DRIVE_FILE_SCOPE,
} from "../services/google-connection.service.js";

process.env.NODE_ENV = "test";

async function makeUser(key: string): Promise<string> {
  const u = await User.create({
    email: `google-${key}@test.co`,
    passwordHash: bcrypt.hashSync("password123", 10),
    firstName: "G",
    lastName: key,
    emailVerified: true,
  });
  return String(u._id);
}

describe("google connection service (#23)", () => {
  let userA = "";
  let userB = "";

  beforeAll(async () => {
    await connectTestDb();
    userA = await makeUser("a");
    userB = await makeUser("b");
  });

  afterAll(async () => {
    await disconnectTestDb();
  });

  beforeEach(() => {
    fake.grantError = false;
    fake.rotateTo = null;
    fake.revoked = [];
    fake.codeCalls = 0;
    fake.accessCalls = 0;
  });

  it("builds a consent URL requesting only drive.file with a signed state", () => {
    const url = buildAuthUrl(userA);
    expect(url).toContain(encodeURIComponent(DRIVE_FILE_SCOPE));
    const state = url.split("state=")[1];
    expect(verifyState(state)).toBe(userA);
  });

  it("rejects tampered and expired state", () => {
    const good = signState(userA);
    expect(() => verifyState(`${good}x`)).toThrow(InvalidGoogleStateError);
    expect(() => verifyState("garbage")).toThrow(InvalidGoogleStateError);
    // Correctly signed (purpose-derived key, AUD-33) but already expired.
    const payload = Buffer.from(
      JSON.stringify({
        v: 1,
        purpose: "jobtailor:google-oauth-state:v1",
        uid: userA,
        feat: "drive",
        nonce: "0123456789abcdef0123",
        iat: Date.now() - 2000,
        exp: Date.now() - 1000,
      }),
      "utf8",
    ).toString("base64url");
    const sig = createHmac("sha256", deriveGoogleStateKey())
      .update(payload)
      .digest("base64url");
    expect(() => verifyState(`${payload}.${sig}`)).toThrow(
      InvalidGoogleStateError,
    );
  });

  it("exchanges the code and stores the refresh token encrypted, never plaintext", async () => {
    const status = await exchangeCode(userA, "code-1", signState(userA));
    expect(status.connected).toBe(true);
    expect(status.scopes).toContain(DRIVE_FILE_SCOPE);

    const raw = await GoogleConnection.collection.findOne({
      userId: (await GoogleConnection.findOne({ userId: userA }).lean().exec())!
        .userId,
    });
    expect(raw?.encryptedRefreshToken).not.toBe("rt-initial");
    expect(String(raw?.encryptedRefreshToken)).not.toContain("rt-initial");
    const conn = await GoogleConnection.findOne({ userId: userA })
      .lean()
      .exec();
    expect(decryptRefreshToken(conn!.encryptedRefreshToken)).toBe("rt-initial");
  });

  it("rejects a state bound to a different user", async () => {
    await expect(
      exchangeCode(userB, "code-2", signState(userA)),
    ).rejects.toThrow(InvalidGoogleStateError);
  });

  it("mints an access token from the stored refresh token", async () => {
    await expect(getAccessToken(userA)).resolves.toBe("at-fresh");
  });

  it("stores a rotated refresh token re-encrypted", async () => {
    fake.rotateTo = "rt-rotated";
    await getAccessToken(userA);
    const conn = await GoogleConnection.findOne({ userId: userA })
      .lean()
      .exec();
    expect(decryptRefreshToken(conn!.encryptedRefreshToken)).toBe("rt-rotated");
  });

  it("flips to disconnected on invalid_grant instead of retrying", async () => {
    fake.grantError = true;
    await expect(getAccessToken(userA)).rejects.toThrow(
      GoogleDisconnectedError,
    );
    const status = await getGoogleStatus(userA);
    expect(status.status).toBe("disconnected");
    expect(status.connected).toBe(false);
    // Subsequent calls refuse immediately without touching Google.
    await expect(getAccessToken(userA)).rejects.toThrow(
      GoogleDisconnectedError,
    );
  });

  it("never-connected users report never_connected and refuse tokens", async () => {
    const status = await getGoogleStatus(userB);
    expect(status.status).toBe("never_connected");
    await expect(getAccessToken(userB)).rejects.toThrow(
      GoogleDisconnectedError,
    );
  });

  it("disconnect revokes at Google and clears the stored token", async () => {
    await exchangeCode(userA, "code-3", signState(userA));
    await disconnectGoogle(userA);
    expect(fake.revoked).toContain("rt-initial");
    const conn = await GoogleConnection.findOne({ userId: userA })
      .lean()
      .exec();
    expect(conn!.status).toBe("disconnected");
    expect(conn!.encryptedRefreshToken).toBe("");
    expect(conn!.scopes).toEqual([]);
  });

  it("AUD-33: state carries a feature claim; gmail/drive buildAuthUrl bind it", () => {
    expect(verifyStateClaims(signState(userA)).feature).toBe("drive");
    expect(verifyStateClaims(signState(userA, "gmail")).feature).toBe("gmail");
    const gmailState = buildAuthUrl(userA, "gmail").split("state=")[1]!;
    expect(verifyStateClaims(gmailState).feature).toBe("gmail");
    expect(verifyStateClaims(gmailState).userId).toBe(userA);
    // Each issuance gets a fresh nonce.
    expect(signState(userA)).not.toBe(signState(userA));
  });

  it("AUD-33: states signed with the raw JWT secret (pre-hardening scheme) are rejected", () => {
    const payload = Buffer.from(
      JSON.stringify({
        uid: userA,
        exp: Date.now() + 60_000,
      }),
      "utf8",
    ).toString("base64url");
    const sig = createHmac("sha256", "bb".repeat(32))
      .update(payload)
      .digest("base64url");
    expect(() => verifyState(`${payload}.${sig}`)).toThrow(
      InvalidGoogleStateError,
    );
  });

  it("AUD-33: state is single-use - a replayed exchange never reaches Google twice", async () => {
    const replayUser = await makeUser("replay");
    const state = signState(replayUser);
    const first = await exchangeCode(replayUser, "code-once", state);
    expect(first.connected).toBe(true);
    expect(fake.codeCalls).toBe(1);
    await expect(exchangeCode(replayUser, "code-once", state)).rejects.toThrow(
      InvalidGoogleStateError,
    );
    // Signature still verifies statelessly; redemption is what burns.
    expect(verifyState(state)).toBe(replayUser);
    expect(fake.codeCalls).toBe(1);
  });

  it("AUD-34: malformed stored refresh token maps to disconnected, not a 500-class throw", async () => {
    const corruptUser = await makeUser("corrupt34");
    await GoogleConnection.create({
      userId: corruptUser,
      provider: "google",
      encryptedRefreshToken: "not-an-envelope",
      scopes: [DRIVE_FILE_SCOPE],
      status: "connected",
    });
    await expect(getAccessToken(corruptUser)).rejects.toThrow(
      GoogleDisconnectedError,
    );
    expect(fake.accessCalls).toBe(0);
    const status = await getGoogleStatus(corruptUser);
    expect(status.status).toBe("disconnected");
    expect(status.connected).toBe(false);
  });

  it("AUD-34: tampered (undecryptable) stored refresh token also maps to disconnected", async () => {
    const tamperedUser = await makeUser("tampered34");
    const parts = encryptRefreshToken("rt-tampered-test").split(".");
    parts[1] = Buffer.from("0123456789abcdef", "utf8").toString("base64");
    await GoogleConnection.create({
      userId: tamperedUser,
      provider: "google",
      encryptedRefreshToken: parts.join("."),
      scopes: [DRIVE_FILE_SCOPE],
      status: "connected",
    });
    await expect(getAccessToken(tamperedUser)).rejects.toThrow(
      GoogleDisconnectedError,
    );
    expect(fake.accessCalls).toBe(0);
    const status = await getGoogleStatus(tamperedUser);
    expect(status.status).toBe("disconnected");
  });

  it("isolates connections per user", async () => {
    await exchangeCode(userB, "code-4", signState(userB));
    const aStatus = await getGoogleStatus(userA);
    const bStatus = await getGoogleStatus(userB);
    expect(aStatus.connected).toBe(false);
    expect(bStatus.connected).toBe(true);
  });
});
