import { describe, it, expect } from "vitest";
import { buildTrustRequest } from "../pages/jobs/trust-request";

describe("buildTrustRequest extraction", () => {
  it("builds the trust endpoint and body", () => {
    expect(buildTrustRequest({ id: "src-1", trustScore: 80 })).toEqual({
      url: "/search/sources/src-1/trust",
      body: { trustScore: 80 },
    });
  });

  it("passes boundary scores through", () => {
    expect(buildTrustRequest({ id: "s", trustScore: 0 }).body).toEqual({
      trustScore: 0,
    });
    expect(buildTrustRequest({ id: "s", trustScore: 100 }).url).toBe(
      "/search/sources/s/trust",
    );
  });
});
