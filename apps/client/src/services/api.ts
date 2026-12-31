import { useAuthStore } from "../stores/authStore";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "/api/v1";

interface ApiOptions extends RequestInit {
  params?: Record<string, string | number>;
}

export interface ApiResponse<T> {
  success: boolean;
  data: T;
  error?: { code: string; message: string };
}

export class ApiError extends Error {
  response?: {
    status: number;
    data: any;
  };

  constructor(status: number, data: any, message: string) {
    super(message);
    this.name = "ApiError";
    this.response = {
      status,
      data,
    };
  }
}

const NETWORK_ERROR_MESSAGE =
  "Network error \u2014 please check your connection and try again.";

/**
 * Why a silent refresh failed. "rejected" means the server refused the
 * refresh cookie (401/403, or a malformed success payload) and the session
 * really is over. "unavailable" means the server gave no verdict (network
 * failure, 5xx, ...): the cookie may still be valid, so callers must not
 * treat it as a logout or wipe the persisted user.
 */
export type SilentRefreshFailureKind = "rejected" | "unavailable";

export type SilentRefreshResult =
  | { status: "restored"; accessToken: string }
  | { status: SilentRefreshFailureKind; httpStatus?: number };

export class SilentRefreshError extends Error {
  readonly kind: SilentRefreshFailureKind;
  readonly status?: number;

  constructor(
    kind: SilentRefreshFailureKind,
    message: string,
    status?: number,
  ) {
    super(message);
    this.name = "SilentRefreshError";
    this.kind = kind;
    this.status = status;
  }
}

/**
 * Decode a base64url JWT segment. Plain atob() only understands standard
 * base64 and throws on the '-'/'_' alphabet JWTs use, so map the alphabet
 * back and re-pad to a multiple of 4 before decoding.
 */
export function decodeBase64UrlPayload<T>(segment: string): T | null {
  try {
    const base64 = segment.replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
    return JSON.parse(atob(padded)) as T;
  } catch {
    return null;
  }
}

/**
 * Typed API client for JobTailor backend.
 * Auto-injects JWT tokens, handles errors consistently.
 * Access token stored in memory (Zustand), refresh token in HttpOnly cookie.
 */
class ApiClient {
  private baseUrl: string;
  private refreshMutex: Promise<string> | null = null;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl;
  }

  private getToken(): string | null {
    // Read access token from Zustand memory state (not localStorage)
    return useAuthStore.getState().accessToken;
  }

  private setToken(token: string): void {
    useAuthStore.getState().setAccessToken(token);
  }

  /**
   * Get or create a mutex for silent refresh to prevent race conditions
   */
  private getRefreshMutex(): Promise<string> {
    if (!this.refreshMutex) {
      this.refreshMutex = this.performSilentRefreshLocked().finally(() => {
        this.refreshMutex = null;
      });
    }
    return this.refreshMutex;
  }

  /**
   * The refresh token rotates server-side and the httpOnly cookie is shared by
   * every tab on this origin, so two tabs refreshing at once makes the second
   * replay a spent token — the server's reuse detection then revokes ALL of
   * the user's sessions. The mutex only serializes within one tab, so hold a
   * cross-tab Web Lock around the call and fall back to the mutex alone where
   * the API is unavailable.
   */
  private async performSilentRefreshLocked(): Promise<string> {
    if (typeof navigator !== "undefined" && "locks" in navigator) {
      return navigator.locks.request("jobtailor:silent-refresh", () =>
        this.performSilentRefresh(),
      );
    }
    return this.performSilentRefresh();
  }

  /**
   * Public silent refresh -- used on app boot to restore a session from the
   * HttpOnly refresh cookie. Returns a typed result so a network failure
   * (cookie may still be valid) is distinguishable from a rejected cookie
   * (401/403): see SilentRefreshResult.
   */
  async trySilentRefreshDetailed(): Promise<SilentRefreshResult> {
    try {
      const accessToken = await this.getRefreshMutex();
      return { status: "restored", accessToken };
    } catch (err) {
      if (err instanceof SilentRefreshError) {
        return err.status !== undefined
          ? { status: err.kind, httpStatus: err.status }
          : { status: err.kind };
      }
      return { status: "unavailable" };
    }
  }

  /**
   * Boolean convenience wrapper kept for existing callers. New code that
   * must react to *why* a refresh failed should use the detailed result.
   */
  async trySilentRefresh(): Promise<boolean> {
    return (await this.trySilentRefreshDetailed()).status === "restored";
  }

  /**
   * Perform silent token refresh using HttpOnly refresh cookie
   */
  private async performSilentRefresh(): Promise<string> {
    let refreshRes: Response;
    try {
      refreshRes = await fetch(`${this.baseUrl}/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
      });
    } catch {
      // Network failure: no verdict from the server, the cookie may still
      // be valid. Never expire the session on this path.
      throw new SilentRefreshError(
        "unavailable",
        "Token refresh network error",
      );
    }

    if (!refreshRes.ok) {
      if (refreshRes.status === 401 || refreshRes.status === 403) {
        // Refresh cookie rejected - the session really is over.
        useAuthStore.getState().setSessionExpired(true);
        throw new SilentRefreshError(
          "rejected",
          "Token refresh failed",
          refreshRes.status,
        );
      }
      // 5xx / 429 / ...: transient server trouble, not a session verdict.
      throw new SilentRefreshError(
        "unavailable",
        "Token refresh failed",
        refreshRes.status,
      );
    }

    const refreshData: unknown = await refreshRes.json().catch(() => null);
    const newAccessToken = (
      refreshData as { data?: { accessToken?: unknown } } | null
    )?.data?.accessToken;

    if (typeof newAccessToken !== "string" || newAccessToken.length === 0) {
      useAuthStore.getState().setSessionExpired(true);
      throw new SilentRefreshError(
        "rejected",
        "Token refresh returned an invalid payload",
      );
    }

    // Save new token to Zustand store (memory only), then arm the
    // proactive timer for this exact token once.
    this.setToken(newAccessToken);
    this.scheduleProactiveRefresh(newAccessToken);

    return newAccessToken;
  }

  /**
   * Proactively refresh token before expiry (at 80% lifetime)
   * For 15min token, refresh at 12min
   */
  private proactiveRefreshTimer: ReturnType<typeof setTimeout> | null = null;
  private scheduledRefreshForToken: string | null = null;

  private scheduleProactiveRefresh(token: string): void {
    // Arm once per token. Re-arming on every request would keep deferring
    // the refresh for active users and it would never fire.
    if (
      token === this.scheduledRefreshForToken &&
      this.proactiveRefreshTimer !== null
    ) {
      return;
    }

    if (this.proactiveRefreshTimer) {
      clearTimeout(this.proactiveRefreshTimer);
    }
    this.proactiveRefreshTimer = null;
    this.scheduledRefreshForToken = null;

    try {
      const parts = token.split(".");
      if (parts.length !== 3) return;

      const payloadPart = parts[1];
      if (!payloadPart) return;

      const payload = decodeBase64UrlPayload<{ exp?: unknown }>(payloadPart);
      if (!payload || typeof payload.exp !== "number") return;

      const expiry = payload.exp * 1000;
      const lifetime = expiry - Date.now();

      // Refresh at 80% of lifetime (e.g., 12min for 15min token)
      const refreshAt = lifetime * 0.8;

      if (refreshAt > 0 && refreshAt < lifetime) {
        this.scheduledRefreshForToken = token;
        this.proactiveRefreshTimer = setTimeout(() => {
          this.proactiveRefreshTimer = null;
          if (this.scheduledRefreshForToken === token) {
            this.scheduledRefreshForToken = null;
          }
          this.getRefreshMutex().catch(() => {
            // A rejected refresh already flagged session-expired inside
            // performSilentRefresh; an unavailable one leaves the session
            // intact for the next request/boot attempt.
          });
        }, refreshAt);
      }
    } catch {
      // Ignore decode errors (decodeBase64UrlPayload already returns null).
    }
  }

  async request<T>(
    endpoint: string,
    options: ApiOptions = {},
  ): Promise<ApiResponse<T>> {
    const { params, ...fetchOptions } = options;
    const token = this.getToken();

    // Build URL with query params
    let url = `${this.baseUrl}${endpoint}`;
    if (params) {
      const searchParams = new URLSearchParams();
      Object.entries(params).forEach(([key, value]) =>
        searchParams.append(key, String(value)),
      );
      url += `?${searchParams.toString()}`;
    }

    // Set headers
    const headers: Record<string, string> = {
      ...(!(options.body instanceof FormData) && {
        "Content-Type": "application/json",
      }),
      ...(options.headers as Record<string, string>),
    };

    if (token) {
      headers["Authorization"] = `Bearer ${token}`;
      // Schedule proactive refresh
      this.scheduleProactiveRefresh(token);
    }

    // Send request with credentials: 'include' to pass cookies (for refreshToken).
    // Network failures (offline, DNS, CORS) are normalized into a typed ApiError.
    let response: Response;
    try {
      response = await fetch(url, {
        ...fetchOptions,
        headers,
        credentials: "include",
      });
    } catch {
      throw new ApiError(0, null, NETWORK_ERROR_MESSAGE);
    }

    // Handle errors
    if (!response.ok) {
      // If 401 and we are not already requesting auth actions, try silent refresh
      if (
        response.status === 401 &&
        !endpoint.includes("/auth/login") &&
        !endpoint.includes("/auth/register") &&
        !endpoint.includes("/auth/refresh")
      ) {
        let newAccessToken: string | null = null;
        try {
          // Use mutex to prevent multiple concurrent refreshes
          newAccessToken = await this.getRefreshMutex();
        } catch (refreshErr) {
          // Only a rejected refresh ends the session. An unavailable
          // refresh (network/5xx) proves nothing about the cookie, so it
          // must not raise the session-expired modal; fall through to the
          // original 401 error below.
          const refreshUnavailable =
            refreshErr instanceof SilentRefreshError &&
            refreshErr.kind === "unavailable";
          if (!refreshUnavailable) {
            useAuthStore.getState().setSessionExpired(true);
          }
        }

        if (newAccessToken !== null) {
          // Retry outside the refresh try/catch: a retry failure (403/404/
          // 5xx/network) is the real error for this request and must
          // propagate as-is, not be conflated with a refresh failure.
          headers["Authorization"] = `Bearer ${newAccessToken}`;
          let retryResponse: Response;
          try {
            retryResponse = await fetch(url, {
              ...fetchOptions,
              headers,
              credentials: "include",
            });
          } catch {
            throw new ApiError(0, null, NETWORK_ERROR_MESSAGE);
          }

          if (retryResponse.ok) {
            return retryResponse.json();
          }

          const retryErrorBody = await retryResponse
            .json()
            .catch(() => ({ error: { message: "Request failed" } }));
          throw new ApiError(
            retryResponse.status,
            retryErrorBody,
            retryErrorBody.error?.message ||
              `API Error: ${retryResponse.status}`,
          );
        }
      }

      const errorBody = await response
        .json()
        .catch(() => ({ error: { message: "Request failed" } }));
      throw new ApiError(
        response.status,
        errorBody,
        errorBody.error?.message || `API Error: ${response.status}`,
      );
    }

    return response.json();
  }

  get<T>(
    endpoint: string,
    params?: Record<string, string | number>,
  ): Promise<ApiResponse<T>> {
    return this.request<T>(endpoint, { method: "GET", params });
  }

  post<T>(endpoint: string, body?: unknown): Promise<ApiResponse<T>> {
    return this.request<T>(endpoint, {
      method: "POST",
      body: body ? JSON.stringify(body) : undefined,
    });
  }

  put<T>(endpoint: string, body?: unknown): Promise<ApiResponse<T>> {
    return this.request<T>(endpoint, {
      method: "PUT",
      body: body ? JSON.stringify(body) : undefined,
    });
  }

  patch<T>(endpoint: string, body?: unknown): Promise<ApiResponse<T>> {
    return this.request<T>(endpoint, {
      method: "PATCH",
      body: body ? JSON.stringify(body) : undefined,
    });
  }

  delete<T>(endpoint: string): Promise<ApiResponse<T>> {
    return this.request<T>(endpoint, { method: "DELETE" });
  }
}

export const api = new ApiClient(API_BASE);
