import { ALERTS_URL } from "./alerts-url";

/**
 * JobsPage alert-read extraction. Pure helper: alert id in, PATCH
 * endpoint out. Verbatim template from the page's markAlertReadMutation,
 * now derived from the shared ALERTS_URL base.
 * Pairs with the dismiss-all constant endpoint (owned by the page —
 * single use, no helper). No network, no state.
 */
export function buildAlertReadUrl(alertId: string): string {
  return `${ALERTS_URL}/${alertId}/read`;
}
