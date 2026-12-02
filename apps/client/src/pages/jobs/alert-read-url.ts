/**
 * JobsPage alert-read extraction. Pure helper: alert id in, PATCH
 * endpoint out. Verbatim template from the page's markAlertReadMutation.
 * Pairs with the dismiss-all constant endpoint (owned by the page —
 * single use, no helper). No network, no state.
 */
export function buildAlertReadUrl(alertId: string): string {
  return `/search/alerts/${alertId}/read`;
}
