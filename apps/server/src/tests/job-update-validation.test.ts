import { describe, it, expect } from "vitest";
import { jobUpdateSchema } from "../routes/job.routes.js";

describe("PUT /jobs/:id validation (#L-batch)", () => {
  it("accepts a valid partial update", () => {
    const result = jobUpdateSchema.safeParse({
      companyName: "Acme",
      status: "applied",
      salaryRange: { min: 100, max: 200, currency: "USD" },
    });
    expect(result.success).toBe(true);
  });

  it("rejects an unknown status value", () => {
    expect(jobUpdateSchema.safeParse({ status: "bogus" }).success).toBe(false);
  });

  it("rejects wrong field types", () => {
    expect(jobUpdateSchema.safeParse({ location: 123 }).success).toBe(false);
    expect(jobUpdateSchema.safeParse({ companyName: 42 }).success).toBe(false);
    expect(
      jobUpdateSchema.safeParse({
        salaryRange: { min: "100", max: 200, currency: "USD" },
      }).success,
    ).toBe(false);
  });

  it("rejects salaryRange with min greater than max", () => {
    expect(
      jobUpdateSchema.safeParse({
        salaryRange: { min: 300, max: 200, currency: "USD" },
      }).success,
    ).toBe(false);
  });

  it("rejects unknown fields (strict, mirrors the controller allowlist)", () => {
    expect(
      jobUpdateSchema.safeParse({ companyName: "Acme", userId: "someone-else" })
        .success,
    ).toBe(false);
  });

  it("treats an empty jobLink as omitted, like the create schema", () => {
    const result = jobUpdateSchema.safeParse({ jobLink: "" });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.jobLink).toBeUndefined();
  });

  it("rejects a too-short JD replacement", () => {
    expect(jobUpdateSchema.safeParse({ jdRawText: "short" }).success).toBe(
      false,
    );
  });
});
