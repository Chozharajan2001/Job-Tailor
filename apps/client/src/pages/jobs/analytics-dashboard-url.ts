/**
 * JobsPage analytics-dashboard extraction. Single shared constant for
 * the /search/analytics/dashboard quality query. Request shape differs
 * per caller (none here), so only the endpoint string moves here —
 * same split as RESUMES_URL / JOBS_URL / WATCHES_URL. No network,
 * no state.
 */
export const ANALYTICS_DASHBOARD_URL = "/search/analytics/dashboard" as const;
