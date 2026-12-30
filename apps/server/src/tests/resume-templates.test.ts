import { describe, expect, it } from "vitest";
import {
  buildResumeHTML,
  resolveResumeTemplateId,
} from "../services/resume-templates.js";
import { RESUME_TEMPLATE_IDS, type IResume } from "../models/Resume.model.js";

const baseResume = {
  versionLabel: "Acme_Senior_Dev_v1",
  tailoredSummary: "Seasoned <b>engineer</b> with a track record.",
  skills: [
    {
      name: "TypeScript",
      category: "Language",
      yearsOfExperience: 5,
      proficiency: "expert",
      isHighlighted: true,
    },
    {
      name: "Node <script>alert(1)</script>",
      category: "Runtime",
      yearsOfExperience: 4,
      proficiency: "advanced",
      isHighlighted: false,
    },
  ],
  experience: [
    {
      company: "Acme <script>alert(2)</script>",
      role: "Senior Dev",
      startDate: "2020",
      endDate: null,
      location: "Remote",
      isCurrentRole: true,
      bullets: [{ id: "b1", text: "Shipped a <safe> feature", tags: [] }],
    },
  ],
  projects: [
    {
      name: "JobTailor",
      description: "Application tracker",
      techStack: ["React", "Node"],
      tags: [],
      highlights: [],
    },
  ],
  atsScore: {
    overallScore: 82,
    keywordMatchScore: 90,
    semanticMatchScore: 75,
    sectionCompletenessScore: 80,
    formatScore: 95,
    breakdown: {
      matchedSkills: [],
      missingSkills: [],
      weakSkills: [],
      actionItems: [],
    },
  },
} as unknown as IResume;

describe("resume templates (#4)", () => {
  it("ships exactly the five template ids", () => {
    expect([...RESUME_TEMPLATE_IDS]).toEqual([
      "classic",
      "modern",
      "minimal",
      "professional",
      "compact",
    ]);
  });

  it.each([...RESUME_TEMPLATE_IDS])(
    "renders %s with all sections in order",
    (id) => {
      const html = buildResumeHTML(baseResume, id);
      expect(html).toContain(`data-template="${id}"`);
      expect(html).toContain("TypeScript");
      expect(html).toContain("Senior Dev");
      expect(html).toContain("JobTailor");
      const skillsAt = html.indexOf("<h2>Skills</h2>");
      const experienceAt = html.indexOf("<h2>Experience</h2>");
      const projectsAt = html.indexOf("<h2>Projects</h2>");
      expect(skillsAt).toBeGreaterThan(-1);
      expect(skillsAt).toBeLessThan(experienceAt);
      expect(experienceAt).toBeLessThan(projectsAt);
    },
  );

  it("escapes all user content in every template", () => {
    for (const id of RESUME_TEMPLATE_IDS) {
      const html = buildResumeHTML(baseResume, id);
      expect(html).not.toContain("<script>alert(1)</script>");
      expect(html).not.toContain("<script>alert(2)</script>");
      expect(html).toContain("&lt;script&gt;");
    }
  });

  it("uses the stored templateId when no explicit template is passed", () => {
    const stored = {
      ...baseResume,
      templateId: "modern",
    } as unknown as IResume;
    expect(buildResumeHTML(stored)).toContain('data-template="modern"');
    // Explicit argument wins over the stored value.
    expect(buildResumeHTML(stored, "compact")).toContain(
      'data-template="compact"',
    );
  });

  it("falls back to classic for missing or invalid template ids", () => {
    expect(resolveResumeTemplateId(undefined)).toBe("classic");
    expect(resolveResumeTemplateId(null)).toBe("classic");
    expect(resolveResumeTemplateId("bogus")).toBe("classic");
    expect(resolveResumeTemplateId("")).toBe("classic");
    expect(resolveResumeTemplateId(42)).toBe("classic");
    const legacy = { ...baseResume } as unknown as IResume;
    expect(buildResumeHTML(legacy)).toContain('data-template="classic"');
  });
});
