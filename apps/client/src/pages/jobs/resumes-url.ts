/**
 * JobsPage resumes extraction. Single shared constant for the
 * /resumes dropdown GET. Request shape differs per caller (none here),
 * so only the endpoint string moves here — same split as
 * JOBS_URL / SOURCES_URL / SAVED_SEARCHES_URL / WATCHES_URL.
 * No network, no state.
 */
export const RESUMES_URL = "/resumes" as const;
