export interface AlertSubscriptionParams {
  id: string;
  inAppEnabled: boolean;
}

export interface AlertSubscriptionRequest {
  url: string;
  body: {
    alertSubscription: {
      emailEnabled: boolean;
      inAppEnabled: boolean;
    };
  };
}

/**
 * JobsPage alert-subscription extraction. Pure helper: toggle params
 * in, PATCH request out. Verbatim endpoint and nested body from the
 * page's toggleAlertSubscriptionMutation (email alerts stay off —
 * in-app is the only user-facing toggle). Mirrors buildTrustRequest /
 * buildWatchToggleRequest. No network, no state.
 */
export function buildAlertSubscriptionRequest({
  id,
  inAppEnabled,
}: AlertSubscriptionParams): AlertSubscriptionRequest {
  return {
    url: `/search/saved/${id}`,
    body: {
      alertSubscription: {
        emailEnabled: false,
        inAppEnabled,
      },
    },
  };
}
