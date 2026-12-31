import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

/**
 * Node 25 exposes a native `localStorage` that throws unless the process was
 * started with --localstorage-file, and it shadows jsdom's. The auth store is
 * created at import time and zustand's persist middleware writes to it
 * immediately, so install an in-memory Storage before importing the client.
 * (Same shim as refresh-lock.test.ts.)
 */
const memory = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  value: {
    getItem: (key: string) => memory.get(key) ?? null,
    setItem: (key: string, value: string) => {
      memory.set(key, value);
    },
    removeItem: (key: string) => {
      memory.delete(key);
    },
    clear: () => memory.clear(),
    key: () => null,
    get length() {
      return memory.size;
    },
  },
});

const { api, ApiError, decodeBase64UrlPayload } =
  await import("../services/api");
const { useAuthStore } = await import("../stores/authStore");

function makeResponse(status: number, body: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as unknown as Response;
}

/** Build a JWT whose payload segment really uses the base64url -/_ alphabet. */
function makeJwt(expSeconds: number): string {
  for (let i = 0; i < 200; i++) {
    const payload = { exp: expSeconds, pad: ">".repeat(i) + "?".repeat(i) };
    const segment = btoa(JSON.stringify(payload))
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");
    if (/[-_]/.test(segment)) {
      return `header.${segment}.sig`;
    }
  }
  throw new Error("test setup: could not build a base64url JWT payload");
}

function resetAuthState(): void {
  useAuthStore.setState({
    user: {
      _id: "u1",
      email: "a@example.com",
      firstName: "A",
      lastName: "B",
    },
    accessToken: "old-token",
    isAuthenticated: true,
    isLoading: false,
    sessionExpired: false,
  });
}

type ApiErrorInstance = InstanceType<typeof ApiError>;

async function captureApiError(
  promise: Promise<unknown>,
): Promise<ApiErrorInstance> {
  const err = await promise.catch((e: unknown) => e);
  expect(err).toBeInstanceOf(ApiError);
  return err as ApiErrorInstance;
}

describe("401 retry separates refresh failure from retry failure (AUD-19)", () => {
  beforeEach(() => {
    resetAuthState();
    vi.unstubAllGlobals();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("surfaces the retry 403 and does not raise session-expired", async () => {
    let protectedCalls = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/auth/refresh")) {
        return makeResponse(200, { data: { accessToken: "new-token" } });
      }
      protectedCalls += 1;
      return protectedCalls === 1
        ? makeResponse(401, { error: { message: "token expired" } })
        : makeResponse(403, { error: { message: "Forbidden resource" } });
    });
    vi.stubGlobal("fetch", fetchMock);

    const err = await captureApiError(api.get("/protected"));

    expect(err.response?.status).toBe(403);
    expect(err.message).toBe("Forbidden resource");
    expect(useAuthStore.getState().sessionExpired).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("propagates a retry network failure as status 0 without session-expired", async () => {
    let protectedCalls = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/auth/refresh")) {
        return makeResponse(200, { data: { accessToken: "new-token" } });
      }
      protectedCalls += 1;
      if (protectedCalls === 1) {
        return makeResponse(401, { error: { message: "token expired" } });
      }
      throw new TypeError("Failed to fetch");
    });
    vi.stubGlobal("fetch", fetchMock);

    const err = await captureApiError(api.get("/protected"));

    expect(err.response?.status).toBe(0);
    expect(err.message).toMatch(/network error/i);
    expect(useAuthStore.getState().sessionExpired).toBe(false);
  });

  it("raises session-expired only when the refresh itself is rejected", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/auth/refresh")) {
        return makeResponse(401, { error: { message: "refresh expired" } });
      }
      return makeResponse(401, { error: { message: "token expired" } });
    });
    vi.stubGlobal("fetch", fetchMock);

    const err = await captureApiError(api.get("/protected"));

    // Original 401 is still what the caller sees...
    expect(err.response?.status).toBe(401);
    expect(err.message).toBe("token expired");
    // ...but now the session-expired modal is raised, correctly.
    expect(useAuthStore.getState().sessionExpired).toBe(true);
  });

  it("does not raise session-expired when refresh is merely unavailable", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/auth/refresh")) {
        throw new TypeError("Failed to fetch");
      }
      return makeResponse(401, { error: { message: "token expired" } });
    });
    vi.stubGlobal("fetch", fetchMock);

    const err = await captureApiError(api.get("/protected"));

    expect(err.response?.status).toBe(401);
    expect(useAuthStore.getState().sessionExpired).toBe(false);
  });
});

describe("silent refresh typed result (AUD-49)", () => {
  beforeEach(() => {
    resetAuthState();
    vi.unstubAllGlobals();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("reports restored with the new access token", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => makeResponse(200, { data: { accessToken: "fresh" } })),
    );
    await expect(api.trySilentRefreshDetailed()).resolves.toEqual({
      status: "restored",
      accessToken: "fresh",
    });
    await expect(api.trySilentRefresh()).resolves.toBe(true);
  });

  it("distinguishes a rejected cookie (401) from a network failure", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => makeResponse(401, { error: { message: "nope" } })),
    );
    await expect(api.trySilentRefreshDetailed()).resolves.toEqual({
      status: "rejected",
      httpStatus: 401,
    });
    await expect(api.trySilentRefresh()).resolves.toBe(false);

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("Failed to fetch");
      }),
    );
    await expect(api.trySilentRefreshDetailed()).resolves.toEqual({
      status: "unavailable",
    });
  });

  it("treats a 5xx refresh response as unavailable, not rejected", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => makeResponse(503, { error: { message: "down" } })),
    );
    await expect(api.trySilentRefreshDetailed()).resolves.toEqual({
      status: "unavailable",
      httpStatus: 503,
    });
    expect(useAuthStore.getState().sessionExpired).toBe(false);
  });
});

describe("proactive refresh scheduling (AUD-47)", () => {
  beforeEach(() => {
    resetAuthState();
    vi.unstubAllGlobals();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    resetAuthState();
  });

  it("decodes base64url payloads containing - and _", () => {
    const token = makeJwt(1893456000);
    const segment = token.split(".")[1] ?? "";
    expect(segment).toMatch(/[-_]/);
    const payload = decodeBase64UrlPayload<{ exp: number }>(segment);
    expect(payload?.exp).toBe(1893456000);
  });

  it("schedules once per token instead of re-arming on every request", async () => {
    vi.useFakeTimers();
    const startMs = Date.now();
    vi.setSystemTime(startMs);
    const expSeconds = Math.floor(startMs / 1000) + 15 * 60;
    const token = makeJwt(expSeconds);
    useAuthStore.getState().setAccessToken(token);

    let refreshCalls = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/auth/refresh")) {
        refreshCalls += 1;
        return makeResponse(200, {
          data: { accessToken: makeJwt(expSeconds + 15 * 60) },
        });
      }
      return makeResponse(200, { data: { ok: true } });
    });
    vi.stubGlobal("fetch", fetchMock);

    await api.get("/data");
    // 6 minutes in, another request with the same token must not defer
    // the already-armed refresh (80% of 15min = 12min from issue).
    await vi.advanceTimersByTimeAsync(6 * 60 * 1000);
    await api.get("/data");
    await vi.advanceTimersByTimeAsync(6 * 60 * 1000 + 1000);

    expect(refreshCalls).toBe(1);
  });
});
