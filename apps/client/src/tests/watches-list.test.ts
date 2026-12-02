import { describe, it, expect } from "vitest";
import { resolveWatchesList } from "../pages/jobs/watches-list";

describe("resolveWatchesList extraction", () => {
  it("passes the watches through verbatim", () => {
    const watches = [{ _id: "watch-1" }];
    expect(resolveWatchesList({ data: { watches } })).toEqual(watches);
  });

  it("falls back to an empty list when the response is missing", () => {
    expect(resolveWatchesList(undefined)).toEqual([]);
    expect(resolveWatchesList(null)).toEqual([]);
    expect(resolveWatchesList({})).toEqual([]);
    expect(resolveWatchesList({ data: undefined })).toEqual([]);
  });
});
