export interface CreateApplicationBody {
  jobId: string;
  resumeId?: string;
  status?: string;
}

export interface ApplicationsRequest {
  url: string;
  body: CreateApplicationBody;
}

/**
 * JobsPage applications extraction. Pure helper: application payload
 * in, POST request out. Verbatim endpoint and passthrough body from
 * the page's createAppMutation. Mirrors buildIngestRequest /
 * buildCreateWatchRequest. No network, no state.
 */
export function buildApplicationsRequest(
  data: CreateApplicationBody,
): ApplicationsRequest {
  return {
    url: "/applications",
    body: data,
  };
}
