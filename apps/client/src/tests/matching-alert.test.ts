import { describe, it, expect } from "vitest";
import { findMatchingAlert } from "../pages/jobs/matching-alert";

describe("findMatchingAlert extraction", () => {
  const alerts = [
    { _id: "a1", canonicalJobId: { _id: "job-1" } },
    { _id: "a2", canonicalJobId: { _id: "job-2" } },
    { _id: "a3", canonicalJobId: null },
  ];

  it("returns the alert whose canonical job matches", () => {
    expect(findMatchingAlert(alerts, "job-2")?._id).toBe("a2");
  });

  it("returns undefined when nothing matches", () => {
    expect(findMatchingAlert(alerts, "job-9")).toBeUndefined();
    expect(findMatchingAlert([], "job-1")).toBeUndefined();
    expect(findMatchingAlert(alerts, "")).toBeUndefined();
  });

  it("ignores alerts without a canonical job id", () => {
    expect(findMatchingAlert([{ _id: "x" }], "job-1")).toBeUndefined();
  });
});
