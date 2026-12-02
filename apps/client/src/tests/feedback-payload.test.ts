import { describe, it, expect } from "vitest";
import { buildFeedbackPayload } from "../pages/jobs/feedback-payload";

describe("buildFeedbackPayload extraction", () => {
  it("maps dead reports onto flag_expired", () => {
    expect(buildFeedbackPayload("job-1", "dead")).toEqual({
      canonicalJobId: "job-1",
      interactionType: "flag_expired",
    });
  });

  it("maps spam reports onto flag_spam", () => {
    expect(buildFeedbackPayload("job-2", "spam")).toEqual({
      canonicalJobId: "job-2",
      interactionType: "flag_spam",
    });
  });

  it("maps still-hiring signals onto still_hiring", () => {
    expect(buildFeedbackPayload("job-3", "still_hiring")).toEqual({
      canonicalJobId: "job-3",
      interactionType: "still_hiring",
    });
  });
});
