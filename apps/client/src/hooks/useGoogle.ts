import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../services/api";
import { queryKeys } from "../lib/queryKeys";

/**
 * Google connection hooks (#23, ADR 0005 option B).
 * Status is the single source of truth for the Settings panel, the
 * Docs import button, and export availability. Token values never
 * reach the client except the short-lived Picker access token.
 */
export interface GoogleStatus {
  configured: boolean;
  connected: boolean;
  status: "connected" | "disconnected" | "never_connected";
  scopes: string[];
  connectedAt: string | null;
}

export interface GoogleExportResult {
  resumeId: string;
  googleDocId: string;
  googleDocUrl: string | null;
}

/** Dashboard/Settings surface data. retry:false matches analytics hooks. */
export function useGoogleStatus() {
  return useQuery({
    queryKey: queryKeys.google.status(),
    queryFn: () => api.get<GoogleStatus>("/google/status"),
    retry: false,
  });
}

/**
 * Fetch the Google consent URL (JSON - the client then navigates).
 * A bare redirect cannot carry the Bearer token this API requires.
 */
export async function fetchGoogleConnectUrl(): Promise<string> {
  const res = await api.get<{ url: string }>("/google/connect");
  return res.data.url;
}

/** Short-lived access token handed to the Google Picker only. */
export async function fetchGooglePickerToken(): Promise<string> {
  const res = await api.get<{ accessToken: string }>("/google/picker-token");
  return res.data.accessToken;
}

export function useDisconnectGoogle() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<GoogleStatus>("/google/disconnect"),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.google.status() });
    },
  });
}

/**
 * Import a Picker-granted Google Doc into the master profile.
 * Invalidates the profile (and resume lists - a new DOCX master
 * version is stored server-side) so every surface refreshes.
 */
export function useGoogleImport() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (fileId: string) => api.post(`/google/import`, { fileId }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.profile.current() });
      queryClient.invalidateQueries({ queryKey: ["resumes"] });
    },
  });
}

/** Export a tailored resume as a NEW Google Doc; returns its link. */
export function useGoogleExport() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (resumeId: string) =>
      api.post<GoogleExportResult>(`/google/export/${resumeId}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["resumes"] });
    },
  });
}
