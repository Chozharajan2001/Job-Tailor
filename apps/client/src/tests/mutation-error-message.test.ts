import { describe, it, expect } from "vitest";
import { getMutationErrorMessage } from "../pages/jobs/mutation-error-message";

describe("getMutationErrorMessage extraction", () => {
  it("prefers the server-provided error message", () => {
    expect(
      getMutationErrorMessage(
        {
          response: { data: { error: { message: "Server says no" } } },
          message: "client",
        },
        "fallback",
      ),
    ).toBe("Server says no");
  });

  it("falls back to the client error message", () => {
    expect(
      getMutationErrorMessage({ message: "Network down" }, "fallback"),
    ).toBe("Network down");
  });

  it("uses the fallback when nothing else is present", () => {
    expect(getMutationErrorMessage({}, "fallback")).toBe("fallback");
    expect(getMutationErrorMessage(null, "fallback")).toBe("fallback");
    expect(getMutationErrorMessage(undefined, "fallback")).toBe("fallback");
  });
});
