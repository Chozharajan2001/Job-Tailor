import { describe, it, expect } from "vitest";
import { buildCreateWatchRequest } from "../pages/jobs/create-watch-request";

describe("buildCreateWatchRequest extraction", () => {
  it("builds the watches collection endpoint and body", () => {
    expect(buildCreateWatchRequest("company", "Acme")).toEqual({
      url: "/search/watches",
      body: { type: "company", value: "Acme" },
    });
  });

  it("passes title watches through verbatim", () => {
    expect(buildCreateWatchRequest("title", "Backend Engineer")).toEqual({
      url: "/search/watches",
      body: { type: "title", value: "Backend Engineer" },
    });
  });
});
