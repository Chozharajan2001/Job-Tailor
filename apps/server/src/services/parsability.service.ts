/**
 * Real-ATS parsability check (#9).
 *
 * The ATS score (#3) is computed from stored profile/JD data and says
 * nothing about the exported PDF itself. This service closes that gap:
 * it generates the resume PDF exactly as a download would, extracts the
 * text back out with pdf-parse (the same extractor the profile upload
 * uses), and verifies that the sections, skills, roles/companies and
 * projects the resume contains all survive machine extraction - the
 * way a real ATS parser (Workday/Greenhouse style) would read them.
 *
 * The verifier is a pure function over (extractedText, resumeShape) so
 * it is golden-testable without a browser; only the thin extraction
 * wrapper touches pdf-parse.
 */
import { PDFParse } from "pdf-parse";
import type { IParsabilityResult } from "../models/Resume.model.js";

export interface ParsabilityResumeInput {
  skills?: ReadonlyArray<{ name: string }>;
  experience?: ReadonlyArray<{ role?: string; company?: string }>;
  projects?: ReadonlyArray<{ name: string }>;
}

function normalize(text: string): string {
  return text.toLowerCase().replace(/\s+/g, " ").trim();
}

function contains(haystack: string, needle: string): boolean {
  const n = normalize(needle);
  return n.length > 0 && haystack.includes(n);
}

/**
 * Extract text from a PDF buffer with pdf-parse (same pattern as the
 * profile PDF upload). Always destroys the parser to release the
 * underlying pdf.js document.
 */
export async function extractPdfText(pdfBuffer: Buffer): Promise<string> {
  const parser = new PDFParse({ data: pdfBuffer });
  try {
    const result = await parser.getText();
    return result.text ?? "";
  } finally {
    await parser.destroy().catch(() => {});
  }
}

/**
 * Pure verification: every section heading the template renders, every
 * skill name, experience role/company and project name must be present
 * in the extracted text. Matching is case-insensitive on whitespace-
 * normalized text, so line wrapping in extraction does not matter.
 */
export function verifyResumeParsability(
  extractedText: string,
  resume: ParsabilityResumeInput,
): IParsabilityResult {
  const text = normalize(extractedText);
  const skills = resume.skills || [];
  const experience = resume.experience || [];
  const projects = resume.projects || [];

  // Mirror resume-templates.ts: "Skills" always renders; Experience and
  // Projects render only when they have entries.
  const expectedSections = ["Skills"];
  if (experience.length > 0) expectedSections.push("Experience");
  if (projects.length > 0) expectedSections.push("Projects");

  if (!text) {
    return {
      verified: false,
      checkedAt: new Date(),
      sectionsFound: [],
      sectionsMissing: expectedSections,
      skillsFound: 0,
      skillsTotal: skills.length,
      issues: [
        "No extractable text found in the generated PDF. The export may be image-only or empty.",
      ],
    };
  }

  const issues: string[] = [];
  const sectionsFound: string[] = [];
  const sectionsMissing: string[] = [];
  for (const section of expectedSections) {
    if (contains(text, section)) {
      sectionsFound.push(section);
    } else {
      sectionsMissing.push(section);
      issues.push(
        `Section heading "${section}" not found in extracted PDF text.`,
      );
    }
  }

  let skillsFound = 0;
  for (const skill of skills) {
    if (contains(text, skill.name)) {
      skillsFound += 1;
    } else {
      issues.push(`Skill "${skill.name}" not found in extracted PDF text.`);
    }
  }

  for (const exp of experience) {
    if (exp.role && !contains(text, exp.role)) {
      issues.push(
        `Experience role "${exp.role}" not found in extracted PDF text.`,
      );
    }
    if (exp.company && !contains(text, exp.company)) {
      issues.push(`Company "${exp.company}" not found in extracted PDF text.`);
    }
  }

  for (const project of projects) {
    if (project.name && !contains(text, project.name)) {
      issues.push(`Project "${project.name}" not found in extracted PDF text.`);
    }
  }

  return {
    verified: issues.length === 0,
    checkedAt: new Date(),
    sectionsFound,
    sectionsMissing,
    skillsFound,
    skillsTotal: skills.length,
    issues,
  };
}

/** Full check: extract text from a generated PDF buffer, then verify. */
export async function checkResumeParsability(
  pdfBuffer: Buffer,
  resume: ParsabilityResumeInput,
): Promise<IParsabilityResult> {
  const text = await extractPdfText(pdfBuffer);
  return verifyResumeParsability(text, resume);
}
