import { describe, it, expect } from "vitest";
import { buildFeedUrl } from "../pages/jobs/feed-url";

describe("buildFeedUrl extraction", () => {
  it("builds the paged feed URL with fixed limit", () => {
    expect(buildFeedUrl(1)).toBe("/search/feed?page=1&limit=15");
  });

  it("passes through later pages", () => {
    expect(buildFeedUrl(3)).toBe("/search/feed?page=3&limit=15");
  });
});
