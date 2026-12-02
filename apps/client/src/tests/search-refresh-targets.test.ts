import { describe, it, expect } from "vitest";
import { resolveSearchRefreshTargets } from "../pages/jobs/search-refresh-targets";

describe("resolveSearchRefreshTargets extraction", () => {
  it("refreshes only search on the search tab", () => {
    expect(resolveSearchRefreshTargets("search")).toEqual({
      refetchFeed: false,
      refetchAnalytics: false,
    });
  });

  it("also refreshes the feed on the feed tab", () => {
    expect(resolveSearchRefreshTargets("feed")).toEqual({
      refetchFeed: true,
      refetchAnalytics: false,
    });
  });

  it("also refreshes analytics on the quality tab", () => {
    expect(resolveSearchRefreshTargets("quality")).toEqual({
      refetchFeed: false,
      refetchAnalytics: true,
    });
  });
});
