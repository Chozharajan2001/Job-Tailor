interface AlertsResponse<T> {
  data?: {
    alerts?: T[];
  } | null;
}

/**
 * JobsPage alerts-list extraction. Pure helper: job alerts response
 * in, alerts array out. Verbatim logic from the page's `alerts`
 * derivation (`alertsRes?.data?.alerts || []`). Generic so the call
 * site keeps its own shape — mirrors resolveSavedSearchesList /
 * resolveFeedList (one fallback per list, no shared generic runtime).
 * No state, no effects.
 */
export function resolveAlertsList<T>(
  alertsRes: AlertsResponse<T> | null | undefined,
): T[] {
  return alertsRes?.data?.alerts || [];
}
