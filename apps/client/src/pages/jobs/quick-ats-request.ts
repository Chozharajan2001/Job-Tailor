export interface QuickATSRequest {
  url: string;
  body: { jobId: string };
}

/**
 * JobsPage quick-ATS extraction. Pure helper: job id in, POST request
 * out. Verbatim endpoint and body from the page's quickATSMutation.
 * Mirrors buildIngestRequest / buildTrustRequest. No network, no state.
 */
export function buildQuickATSRequest(jobId: string): QuickATSRequest {
  return {
    url: "/resumes/quick-ats-check",
    body: { jobId },
  };
}
