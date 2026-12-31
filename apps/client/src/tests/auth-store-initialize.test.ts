import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * Node 25 localStorage shim (see refresh-lock.test.ts): the persisted auth
 * store is created at import time and writes to localStorage immediately.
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

const refreshDetailed = vi.fn();

vi.mock("../services/api", () => ({
  api: {
    trySilentRefreshDetailed: (...args: unknown[]) => refreshDetailed(...args),
    trySilentRefresh: vi.fn(),
  },
}));

const { useAuthStore } = await import("../stores/authStore");

const persistedUser = {
  _id: "u1",
  email: "a@example.com",
  firstName: "Ada",
  lastName: "Lovelace",
};

/**
 * AUD-49: a boot-time network failure must not wipe the persisted user
 * (the refresh cookie may still be valid); only a rejected cookie clears it.
 */
describe("authStore.initialize boot refresh (AUD-49)", () => {
  beforeEach(() => {
    refreshDetailed.mockReset();
    useAuthStore.setState({
      user: persistedUser,
      accessToken: null,
      isAuthenticated: false,
      isLoading: true,
      sessionExpired: false,
    });
  });

  it("keeps the persisted user when refresh is unavailable (network)", async () => {
    refreshDetailed.mockResolvedValue({ status: "unavailable" });

    await useAuthStore.getState().initialize();

    const state = useAuthStore.getState();
    expect(state.user).toEqual(persistedUser);
    expect(state.isAuthenticated).toBe(false);
    expect(state.isLoading).toBe(false);
    expect(state.sessionExpired).toBe(false);
  });

  it("clears the persisted user when the cookie is rejected (401)", async () => {
    refreshDetailed.mockResolvedValue({ status: "rejected", httpStatus: 401 });

    await useAuthStore.getState().initialize();

    const state = useAuthStore.getState();
    expect(state.user).toBeNull();
    expect(state.isAuthenticated).toBe(false);
    expect(state.isLoading).toBe(false);
  });

  it("authenticates when the refresh is restored", async () => {
    refreshDetailed.mockResolvedValue({
      status: "restored",
      accessToken: "fresh-token",
    });

    await useAuthStore.getState().initialize();

    const state = useAuthStore.getState();
    expect(state.user).toEqual(persistedUser);
    expect(state.isAuthenticated).toBe(true);
    expect(state.isLoading).toBe(false);
  });
});
