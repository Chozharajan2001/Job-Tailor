import { describe, it, expect } from "vitest";
import { resolveFeedList } from "../pages/jobs/feed-list";

describe("resolveFeedList extraction", () => {
  it("passes the curated feed through verbatim", () => {
    const feed = [{ _id: "feed-1" }];
    expect(resolveFeedList({ data: { feed } })).toEqual(feed);
  });

  it("falls back to an empty list when the response is missing", () => {
    expect(resolveFeedList(undefined)).toEqual([]);
    expect(resolveFeedList(null)).toEqual([]);
    expect(resolveFeedList({})).toEqual([]);
    expect(resolveFeedList({ data: undefined })).toEqual([]);
  });
});
