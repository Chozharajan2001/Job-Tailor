import { describe, it, expect } from "vitest";
import {
  buildIngestSuccessMessage,
  buildIngestErrorMessage,
} from "../pages/jobs/ingest-messages";

describe("buildIngestSuccessMessage extraction", () => {
  it("formats the crawled job title and company", () => {
    expect(
      buildIngestSuccessMessage({
        jobTitle: "Backend Engineer",
        companyName: "Acme",
      }),
    ).toBe('Job successfully crawled & indexed: "Backend Engineer" at Acme');
  });
});

describe("buildIngestErrorMessage extraction", () => {
  it("prefixes the server-provided message", () => {
    expect(
      buildIngestErrorMessage({
        response: { data: { error: { message: "Bad URL" } } },
        message: "client",
      }),
    ).toBe("Ingestion failed: Bad URL");
  });

  it("prefixes the client message and falls back safely", () => {
    expect(buildIngestErrorMessage({ message: "Network down" })).toBe(
      "Ingestion failed: Network down",
    );
    expect(buildIngestErrorMessage(null)).toBe(
      "Ingestion failed: Unknown error",
    );
  });
});
