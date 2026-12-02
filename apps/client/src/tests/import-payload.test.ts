import { describe, it, expect } from "vitest";
import { buildImportJobPayload } from "../pages/jobs/import-payload";

describe("buildImportJobPayload extraction", () => {
  it("maps a search job onto the create-job payload", () => {
    expect(
      buildImportJobPayload({
        companyName: "Acme",
        jobTitle: "Backend Engineer",
        location: "Remote",
        workType: "remote",
        employmentType: "contract",
        description: "Build things.",
        applyUrl: "https://acme.example/jobs/123",
        sourceUrl: "https://source.example/x",
      }),
    ).toEqual({
      companyName: "Acme",
      jobTitle: "Backend Engineer",
      location: "Remote",
      workType: "remote",
      employmentType: "contract",
      jdRawText: "Build things.",
      jobLink: "https://acme.example/jobs/123",
    });
  });

  it("defaults employment type and drops unsafe links", () => {
    const payload = buildImportJobPayload({
      companyName: "Acme",
      jobTitle: "Backend Engineer",
      location: "Remote",
      workType: "remote",
      description: "Build things.",
      applyUrl: "javascript:alert(1)",
      sourceUrl: "",
    });
    expect(payload.employmentType).toBe("full-time");
    expect(payload.jobLink).toBeUndefined();
  });

  it("falls back to sourceUrl when applyUrl is missing", () => {
    const payload = buildImportJobPayload({
      companyName: "Acme",
      jobTitle: "Backend Engineer",
      location: "Remote",
      workType: "remote",
      description: "Build things.",
      sourceUrl: "https://source.example/job/9",
    });
    expect(payload.jobLink).toBe("https://source.example/job/9");
  });
});
