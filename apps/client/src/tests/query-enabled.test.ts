import { describe, it, expect } from "vitest";
import {
  isGlobalSearchActive,
  isFeedQueryEnabled,
  isQualityQueryEnabled,
} from "../pages/jobs/query-enabled";

describe("query-enabled extraction", () => {
  it("gates global-scope queries on the global tab", () => {
    expect(isGlobalSearchActive("global")).toBe(true);
    expect(isGlobalSearchActive("tracker")).toBe(false);
  });

  it("gates the feed query on global + feed", () => {
    expect(isFeedQueryEnabled("global", "feed")).toBe(true);
    expect(isFeedQueryEnabled("global", "search")).toBe(false);
    expect(isFeedQueryEnabled("tracker", "feed")).toBe(false);
  });

  it("gates the analytics query on global + quality", () => {
    expect(isQualityQueryEnabled("global", "quality")).toBe(true);
    expect(isQualityQueryEnabled("global", "feed")).toBe(false);
    expect(isQualityQueryEnabled("tracker", "quality")).toBe(false);
  });
});
