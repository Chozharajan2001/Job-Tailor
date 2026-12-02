import { describe, it, expect } from "vitest";
import { resolveAlertsList } from "../pages/jobs/alerts-list";

describe("resolveAlertsList extraction", () => {
  it("passes the job alerts through verbatim", () => {
    const alerts = [{ _id: "alert-1" }];
    expect(resolveAlertsList({ data: { alerts } })).toEqual(alerts);
  });

  it("falls back to an empty list when the response is missing", () => {
    expect(resolveAlertsList(undefined)).toEqual([]);
    expect(resolveAlertsList(null)).toEqual([]);
    expect(resolveAlertsList({})).toEqual([]);
    expect(resolveAlertsList({ data: undefined })).toEqual([]);
  });
});
