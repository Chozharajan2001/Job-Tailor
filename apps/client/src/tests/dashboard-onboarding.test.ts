import { describe, expect, it } from "vitest";
import {
  isDashboardEmpty,
  ONBOARDING_STEPS,
} from "../utils/dashboardOnboarding";

describe("dashboard onboarding (#7)", () => {
  it("treats missing data as unknown, not empty (AUD-20)", () => {
    // A failed/not-yet-loaded overview must never look like a new account.
    expect(isDashboardEmpty(undefined)).toBe(false);
    expect(isDashboardEmpty(null)).toBe(false);
  });

  it("treats all-zero data as empty", () => {
    expect(isDashboardEmpty({})).toBe(true);
    expect(
      isDashboardEmpty({
        totalApplications: 0,
        averageATSScore: 0,
        pipelineFunnel: { saved: 0, applied: 0 },
      }),
    ).toBe(true);
  });

  it("is not empty once there is any progress", () => {
    expect(isDashboardEmpty({ totalApplications: 1 })).toBe(false);
    expect(
      isDashboardEmpty({ totalApplications: 0, pipelineFunnel: { saved: 2 } }),
    ).toBe(false);
    expect(isDashboardEmpty({ averageATSScore: 72 })).toBe(false);
  });

  it("defines the three steps in order with their routes", () => {
    expect(ONBOARDING_STEPS.map((s) => s.path)).toEqual([
      "/profile",
      "/jobs",
      "/tailor",
    ]);
    for (const step of ONBOARDING_STEPS) {
      expect(step.title.length).toBeGreaterThan(0);
      expect(step.description.length).toBeGreaterThan(0);
      expect(step.cta.length).toBeGreaterThan(0);
    }
  });
});
