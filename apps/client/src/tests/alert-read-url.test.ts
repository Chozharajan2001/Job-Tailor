import { describe, it, expect } from "vitest";
import { buildAlertReadUrl } from "../pages/jobs/alert-read-url";

describe("buildAlertReadUrl extraction", () => {
  it("builds the per-alert read endpoint", () => {
    expect(buildAlertReadUrl("a1")).toBe("/search/alerts/a1/read");
  });

  it("interpolates any alert id verbatim", () => {
    expect(buildAlertReadUrl("xyz-9")).toBe("/search/alerts/xyz-9/read");
  });
});
