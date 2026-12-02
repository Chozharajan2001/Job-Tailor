import { describe, it, expect } from "vitest";
import { buildWatchDeleteUrl } from "../pages/jobs/watch-delete-url";

describe("buildWatchDeleteUrl extraction", () => {
  it("builds the per-watch delete endpoint", () => {
    expect(buildWatchDeleteUrl("w1")).toBe("/search/watches/w1");
  });

  it("interpolates any watch id verbatim", () => {
    expect(buildWatchDeleteUrl("xyz-9")).toBe("/search/watches/xyz-9");
  });
});
