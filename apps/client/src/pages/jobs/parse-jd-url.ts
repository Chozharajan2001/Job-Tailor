/**
 * JobsPage parse-JD extraction. Pure helper: job id in, parse endpoint
 * out. Verbatim template from the page's parseJDMutation. Mirrors
 * buildAlertReadUrl / buildFeedUrl. No network, no state.
 */
export function buildParseJDUrl(jobId: string): string {
  return `/jobs/${jobId}/parse`;
}
