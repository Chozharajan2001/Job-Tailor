import { describe, it, expect } from "vitest";
import { buildIngestRequest } from "../pages/jobs/ingest-request";

describe("buildIngestRequest extraction", () => {
  it("builds the ingest endpoint and body", () => {
    expect(buildIngestRequest("https://acme.example/jobs/123")).toEqual({
      url: "/search/ingest/url",
      body: { url: "https://acme.example/jobs/123" },
    });
  });

  it("passes the raw input through", () => {
    expect(buildIngestRequest("").body).toEqual({ url: "" });
  });
});
