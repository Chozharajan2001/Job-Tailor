import { describe, it, expect } from "vitest";
import { FEED_INVALIDATION_KEY } from "../pages/jobs/feed-invalidation-key";

describe("feed-invalidation-key extraction", () => {
  it("points at the shared feed invalidation prefix", () => {
    expect(FEED_INVALIDATION_KEY).toEqual(["feed"]);
  });

  it("is a stable module constant the still-hiring invalidation can share", () => {
    expect(Array.isArray(FEED_INVALIDATION_KEY)).toBe(true);
    expect(FEED_INVALIDATION_KEY[0]).toBe("feed");
  });
});
