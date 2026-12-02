import { describe, it, expect } from "vitest";
import { buildWatchToggleRequest } from "../pages/jobs/watch-toggle-request";

describe("buildWatchToggleRequest extraction", () => {
  it("builds the watch endpoint and body", () => {
    expect(buildWatchToggleRequest({ id: "w1", isEnabled: true })).toEqual({
      url: "/search/watches/w1",
      body: { isEnabled: true },
    });
  });

  it("passes disabling through", () => {
    expect(buildWatchToggleRequest({ id: "w2", isEnabled: false })).toEqual({
      url: "/search/watches/w2",
      body: { isEnabled: false },
    });
  });
});
