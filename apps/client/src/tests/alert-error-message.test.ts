import { describe, it, expect } from "vitest";
import { getAlertErrorMessage } from "../pages/jobs/alert-error-message";

describe("getAlertErrorMessage extraction", () => {
  it("prefers the server-provided message", () => {
    expect(
      getAlertErrorMessage(
        { response: { data: { error: { message: "Server says no" } } } },
        "fallback",
      ),
    ).toBe("Server says no");
  });

  it("uses the fallback when no server message exists", () => {
    expect(getAlertErrorMessage({}, "fallback")).toBe("fallback");
    expect(getAlertErrorMessage({ message: "client-only" }, "fallback")).toBe(
      "fallback",
    );
  });

  it("is null-safe", () => {
    expect(getAlertErrorMessage(null, "fallback")).toBe("fallback");
    expect(getAlertErrorMessage(undefined, "fallback")).toBe("fallback");
  });
});
