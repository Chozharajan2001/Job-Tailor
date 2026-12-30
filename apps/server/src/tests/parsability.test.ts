import { describe, it, expect } from "vitest";
import { verifyResumeParsability } from "../services/parsability.service.js";

const resume = {
  skills: [{ name: "React" }, { name: "TypeScript" }],
  experience: [{ role: "Senior Dev", company: "Acme" }],
  projects: [{ name: "CoolApp" }],
};

describe("verifyResumeParsability (#9)", () => {
  it("verifies when every heading/skill/role/company/project survives extraction", () => {
    const text = [
      "JobTailor Resume",
      "Skills",
      "React TypeScript",
      "Experience",
      "Senior Dev",
      "Acme - 2020 - Present",
      "Projects",
      "CoolApp",
    ].join("\n");
    const result = verifyResumeParsability(text, resume);
    expect(result.verified).toBe(true);
    expect(result.issues).toEqual([]);
    expect(result.sectionsFound).toEqual(["Skills", "Experience", "Projects"]);
    expect(result.sectionsMissing).toEqual([]);
    expect(result.skillsFound).toBe(2);
    expect(result.skillsTotal).toBe(2);
    expect(result.checkedAt).toBeInstanceOf(Date);
  });

  it("is case and whitespace insensitive (extraction line wrapping)", () => {
    const text =
      "SKILLS\nREACT   typescript\n experience \n senior   dev acme\nPROJECTS coolapp";
    expect(verifyResumeParsability(text, resume).verified).toBe(true);
  });

  it("flags a missing skill by name and counts only survivors", () => {
    const text = "Skills React Experience Senior Dev Acme Projects CoolApp";
    const result = verifyResumeParsability(text, resume);
    expect(result.verified).toBe(false);
    expect(result.skillsFound).toBe(1);
    expect(result.issues).toContain(
      'Skill "TypeScript" not found in extracted PDF text.',
    );
  });

  it("flags a missing section heading", () => {
    const text = "Skills React TypeScript Senior Dev Acme CoolApp";
    const result = verifyResumeParsability(text, resume);
    expect(result.verified).toBe(false);
    expect(result.sectionsMissing).toEqual(["Experience", "Projects"]);
    expect(result.issues).toContain(
      'Section heading "Experience" not found in extracted PDF text.',
    );
  });

  it("flags missing role, company and project names", () => {
    const text = "Skills React TypeScript Experience Projects";
    const result = verifyResumeParsability(text, resume);
    expect(result.issues).toContain(
      'Experience role "Senior Dev" not found in extracted PDF text.',
    );
    expect(result.issues).toContain(
      'Company "Acme" not found in extracted PDF text.',
    );
    expect(result.issues).toContain(
      'Project "CoolApp" not found in extracted PDF text.',
    );
  });

  it("short-circuits on empty extraction (image-only PDF)", () => {
    const result = verifyResumeParsability("   \n  ", resume);
    expect(result.verified).toBe(false);
    expect(result.sectionsFound).toEqual([]);
    expect(result.sectionsMissing).toEqual([
      "Skills",
      "Experience",
      "Projects",
    ]);
    expect(result.skillsFound).toBe(0);
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0]).toMatch(/No extractable text/);
  });

  it("only expects the Skills heading when there is no experience/projects", () => {
    const result = verifyResumeParsability("Skills React", {
      skills: [{ name: "React" }],
      experience: [],
      projects: [],
    });
    expect(result.verified).toBe(true);
    expect(result.sectionsFound).toEqual(["Skills"]);
  });
});
