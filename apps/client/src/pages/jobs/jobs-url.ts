/**
 * JobsPage jobs-endpoint extraction. Single shared constant for the
 * three /jobs call sites (list GET, import POST, create POST). The
 * request bodies differ per caller so only the endpoint string moves
 * here — same split as FEEDBACK_URL and SOURCES_URL. No network,
 * no state.
 */
export const JOBS_URL = "/jobs" as const;
