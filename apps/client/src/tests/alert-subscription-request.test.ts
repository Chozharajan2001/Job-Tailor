import { describe, it, expect } from "vitest";
import { buildAlertSubscriptionRequest } from "../pages/jobs/alert-subscription-request";

describe("buildAlertSubscriptionRequest extraction", () => {
  it("builds the saved-search endpoint and nested body", () => {
    expect(
      buildAlertSubscriptionRequest({ id: "s1", inAppEnabled: true }),
    ).toEqual({
      url: "/search/saved/s1",
      body: { alertSubscription: { emailEnabled: false, inAppEnabled: true } },
    });
  });

  it("passes disabling through", () => {
    expect(
      buildAlertSubscriptionRequest({ id: "s2", inAppEnabled: false }),
    ).toEqual({
      url: "/search/saved/s2",
      body: { alertSubscription: { emailEnabled: false, inAppEnabled: false } },
    });
  });
});
