export interface AttachResumeParams {
  jobId: string;
  resumeId: string;
}

export interface AttachResumeRequest {
  url: string;
  body: { resumeId: string };
}

/**
 * JobsPage attach-resume extraction. Pure helper: ids in, PATCH
 * request out. Verbatim endpoint and body from the page's
 * attachResumeMutation. Mirrors buildTrustRequest /
 * buildWatchToggleRequest. No network, no state.
 */
export function buildAttachResumeRequest({
  jobId,
  resumeId,
}: AttachResumeParams): AttachResumeRequest {
  return {
    url: `/jobs/${jobId}/attach-resume`,
    body: { resumeId },
  };
}
