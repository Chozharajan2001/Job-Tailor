import { describe, it, expect } from "vitest";
import { buildFeedQueryKey } from "../pages/jobs/feed-query-key";

describe("buildFeedQueryKey extraction", () => {
  it("builds the scoped feed key for page one", () => {
    expect(buildFeedQueryKey(1)).toEqual(["job-feed", 1]);
  });

  it("changes identity when paging", () => {
    const a = buildFeedQueryKey(1);
    const b = buildFeedQueryKey(2);
    expect(a).not.toEqual(b);
    expect(b).toEqual(["job-feed", 2]);
  });
});
