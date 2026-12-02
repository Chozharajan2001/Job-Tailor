import { describe, it, expect } from "vitest";
import {
  buildCreateWatchPayload,
  parseWatchType,
} from "../pages/jobs/watch-payload";

describe("buildCreateWatchPayload extraction", () => {
  it("passes type and value through verbatim", () => {
    expect(buildCreateWatchPayload("company", "Acme")).toEqual({
      type: "company",
      value: "Acme",
    });
  });

  it("keeps title type intact", () => {
    expect(buildCreateWatchPayload("title", "Backend")).toEqual({
      type: "title",
      value: "Backend",
    });
  });
});

describe("parseWatchType extraction", () => {
  it("accepts the two known watch types", () => {
    expect(parseWatchType("company")).toBe("company");
    expect(parseWatchType("title")).toBe("title");
  });

  it("falls back to company for unknown values", () => {
    expect(parseWatchType("other")).toBe("company");
    expect(parseWatchType("")).toBe("company");
  });
});
