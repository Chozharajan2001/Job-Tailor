import { describe, it, expect } from "vitest";
import {
  normalizeJobUrl,
  buildDedupeUrlRegex,
} from "../services/deduplication.service.js";

/**
 * Layer-1 dedupe URL matching (#12 residuals). The pre-fix matcher used
 * a bare prefix regex on the query-stripped URL: /jobs/1 also matched
 * stored /jobs/12, and fragments were not stripped. The anchored
 * boundary regex must match cosmetic variants (query, fragment,
 * trailing slash) and reject prefix bleed.
 */
describe("dedupe URL normalization (#12)", () => {
  it("strips query, fragment and trailing slash; lowercases", () => {
    expect(
      normalizeJobUrl("HTTPS://Example.com/Jobs/1/?utm_source=x#top"),
    ).toBe("https://example.com/jobs/1");
    expect(normalizeJobUrl("https://example.com/jobs/1")).toBe(
      "https://example.com/jobs/1",
    );
  });

  it("matches cosmetic variants of the same posting URL", () => {
    const re = buildDedupeUrlRegex(
      "https://example.com/jobs/1?utm_medium=cpc#apply",
    );
    expect(re.test("https://example.com/jobs/1")).toBe(true);
    expect(re.test("https://example.com/jobs/1/")).toBe(true);
    expect(re.test("https://example.com/jobs/1?ref=feed")).toBe(true);
    expect(re.test("https://example.com/jobs/1#details")).toBe(true);
  });

  it("does not prefix-match a different posting (jobs/1 vs jobs/12)", () => {
    const re = buildDedupeUrlRegex("https://example.com/jobs/1");
    expect(re.test("https://example.com/jobs/12")).toBe(false);
    expect(re.test("https://example.com/jobs/1/apply")).toBe(true);
  });

  it("does not match a different host or path", () => {
    const re = buildDedupeUrlRegex("https://example.com/jobs/1");
    expect(re.test("https://other.example.com/jobs/1")).toBe(false);
    expect(re.test("https://example.com/jobs/2")).toBe(false);
  });
});
