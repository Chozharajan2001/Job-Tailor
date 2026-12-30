import { describe, expect, it } from "vitest";
import {
  RESUME_TEMPLATE_IDS,
  RESUME_TEMPLATE_OPTIONS,
  normalizeResumeTemplateId,
} from "../utils/resumeTemplates";

describe("resume template options (#4)", () => {
  it("lists the same five template ids as the server", () => {
    expect([...RESUME_TEMPLATE_IDS]).toEqual([
      "classic",
      "modern",
      "minimal",
      "professional",
      "compact",
    ]);
    expect(RESUME_TEMPLATE_OPTIONS.map((o) => o.id)).toEqual([
      ...RESUME_TEMPLATE_IDS,
    ]);
  });

  it("gives every option a unique label and a description", () => {
    const labels = RESUME_TEMPLATE_OPTIONS.map((o) => o.label);
    expect(new Set(labels).size).toBe(labels.length);
    for (const option of RESUME_TEMPLATE_OPTIONS) {
      expect(option.description.length).toBeGreaterThan(0);
    }
  });

  it("normalizes valid ids and falls back to classic", () => {
    expect(normalizeResumeTemplateId("modern")).toBe("modern");
    expect(normalizeResumeTemplateId("compact")).toBe("compact");
    expect(normalizeResumeTemplateId(undefined)).toBe("classic");
    expect(normalizeResumeTemplateId("bogus")).toBe("classic");
    expect(normalizeResumeTemplateId(null)).toBe("classic");
  });
});
