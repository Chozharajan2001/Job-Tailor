/**
 * Resume PDF templates (#4).
 *
 * Five CSS-distinct layouts over one identical content structure:
 * every template emits the same sections in the same DOM order
 * (summary, ATS score, skills, experience, projects) with all user
 * content HTML-escaped, so machine readability does not depend on
 * the chosen template. "classic" is the pre-#4 rendering and is the
 * default for resumes stored before templateId existed.
 */
import type { IResume, ResumeTemplateId } from "../models/Resume.model.js";
import {
  RESUME_TEMPLATE_IDS,
  DEFAULT_RESUME_TEMPLATE_ID,
} from "../models/Resume.model.js";
import { escapeHtml } from "../utils/escape-html.js";

export function resolveResumeTemplateId(value: unknown): ResumeTemplateId {
  return typeof value === "string" &&
    (RESUME_TEMPLATE_IDS as readonly string[]).includes(value)
    ? (value as ResumeTemplateId)
    : DEFAULT_RESUME_TEMPLATE_ID;
}

function skillsHTML(resume: IResume): string {
  return (resume.skills || [])
    .map((s) => `<span class="skill">${escapeHtml(s.name)}</span>`)
    .join("");
}

function experienceHTML(resume: IResume): string {
  return (resume.experience || [])
    .map((e) => {
      const dateRange = `${escapeHtml(e.startDate || "")} - ${
        e.endDate ? escapeHtml(e.endDate) : "Present"
      }`;
      return `
        <div class="section-block">
          <div class="block-header">
            <h3>${escapeHtml(e.role || "")}</h3>
            <span class="meta">${escapeHtml(e.company || "")} &#183; ${dateRange}</span>
          </div>
          ${e.location ? `<p class="location">${escapeHtml(e.location)}</p>` : ""}
          <ul class="bullets">
            ${(e.bullets || []).map((b) => `<li>${escapeHtml(b.text)}</li>`).join("")}
          </ul>
        </div>`;
    })
    .join("");
}

function projectsHTML(resume: IResume): string {
  return (resume.projects || [])
    .map((p) => {
      const techStack = p.techStack || [];
      return `
        <div class="project-item">
          <h3>${escapeHtml(p.name || "")}</h3>
          <p class="project-desc">${escapeHtml(p.description || "")}</p>
          ${techStack.length > 0 ? `<p class="tech-stack">${techStack.map((t) => escapeHtml(t)).join(" | ")}</p>` : ""}
        </div>`;
    })
    .join("");
}

function scoreHTML(resume: IResume): string {
  if (!resume.atsScore) return "";
  const overall = Number(resume.atsScore.overallScore) || 0;
  const bg =
    overall >= 80
      ? "#dcfce7;color:#166534;border:1px solid #bbf7d0"
      : overall >= 60
        ? "#fef9c3;color:#854d0e;border:1px solid #fde68a"
        : "#fee2e2;color:#991b1b;border:1px solid #fecaca";
  return `
<div class="ats-header">
  <h2>ATS Match Score</h2>
  <span class="score-badge" style="background:${bg}">${overall}/100</span>
</div>
<ul class="score-row">
  <li>Keywords: ${Number(resume.atsScore.keywordMatchScore) || 0}%</li>
  <li>Semantic: ${Number(resume.atsScore.semanticMatchScore) || 0}%</li>
  <li>Format: ${Number(resume.atsScore.formatScore) || 0}%</li>
</ul>`;
}

const BASE_CSS = `
  * { margin: 0; padding: 0; box-sizing: border-box; }
  .summary { line-height: 1.55; margin-bottom: 14pt; }
  .skills-container { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 6px; }
  .section-block { margin-bottom: 12pt; page-break-inside: avoid; }
  .block-header { display: flex; justify-content: space-between; align-items: baseline; flex-wrap: wrap; gap: 4px; }
  .location { margin-top: 1pt; }
  .bullets { list-style: none; padding-left: 0; margin-top: 5pt; }
  .bullets li { position: relative; padding-left: 14px; margin-bottom: 3pt; }
  .project-item { margin-bottom: 10pt; page-break-inside: avoid; }
  .project-desc { margin: 2pt 0; }
  .score-badge { display: inline-flex; align-items: center; gap: 4px; padding: 3px 8px; border-radius: 99px; font-size: 8.5pt; font-weight: 700; margin-top: 4px; }
  .ats-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8pt; padding-bottom: 6pt; border-bottom: 1px dashed #d1d5db; }
  .score-row { list-style: none; padding: 0; display: flex; gap: 16pt; font-size: 9pt; margin-bottom: 12pt; }
  .masthead { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 6pt; }
  .generated { font-size: 8.5pt; }
  .letter-meta { font-size: 10.5pt; margin-bottom: 10pt; }
  .letter-body { margin-top: 6pt; }
  .letter-body p { margin-bottom: 10pt; line-height: 1.6; }
`;

const TEMPLATE_CSS: Record<ResumeTemplateId, string> = {
  classic: `
  body { font-family: 'Segoe UI', -apple-system, BlinkMacSystemFont, sans-serif; font-size: 11pt; line-height: 1.5; color: #1a1a2e; background: #fff; max-width: 8.5in; margin: 0 auto; padding: 0.6in 0.75in; }
  h1 { font-size: 20pt; color: #2563eb; margin-bottom: 2pt; letter-spacing: -0.5pt; }
  h2 { font-size: 13pt; text-transform: uppercase; letter-spacing: 1.5pt; color: #374151; border-bottom: 2px solid #2563eb; padding-bottom: 4px; margin-top: 16pt; margin-bottom: 10pt; }
  h3 { font-size: 12pt; color: #111827; margin-bottom: 3pt; }
  .summary { font-size: 10.5pt; color: #4b5563; }
  .skill { display: inline-block; padding: 3px 9px; font-size: 9.5pt; background: #eff6ff; color: #1d4ed8; border-radius: 999px; border: 1px solid #bfdbfe; font-weight: 500; }
  .meta, .location { font-size: 9.5pt; color: #6b7280; }
  .bullets li { font-size: 10.5pt; line-height: 1.45; }
  .bullets li::before { content: '\\25B8'; position: absolute; left: 0; color: #2563eb; font-weight: bold; }
  .project-item h3 { font-size: 11pt; }
  .project-desc { font-size: 10pt; color: #4b5563; }
  .tech-stack { font-size: 9pt; color: #6b7280; }
  .generated { color: #9ca3af; }
  .score-row { color: #6b7280; }`,
  modern: `
  body { font-family: Inter, 'Segoe UI', -apple-system, sans-serif; font-size: 11pt; line-height: 1.5; color: #18181b; background: #fff; max-width: 8.5in; margin: 0 auto; padding: 0.6in 0.75in; border-top: 8px solid #7c3aed; }
  h1 { font-size: 21pt; color: #7c3aed; margin-bottom: 2pt; letter-spacing: -0.5pt; }
  h2 { font-size: 12pt; text-transform: uppercase; letter-spacing: 2pt; color: #7c3aed; border-bottom: 2px solid #7c3aed; padding-bottom: 4px; margin-top: 16pt; margin-bottom: 10pt; }
  h3 { font-size: 12pt; color: #18181b; margin-bottom: 3pt; }
  .summary { font-size: 10.5pt; color: #3f3f46; }
  .skill { display: inline-block; padding: 3px 10px; font-size: 9.5pt; background: #7c3aed; color: #ffffff; border-radius: 6px; font-weight: 600; }
  .meta, .location { font-size: 9.5pt; color: #71717a; }
  .bullets li { font-size: 10.5pt; line-height: 1.45; }
  .bullets li::before { content: '\\25B8'; position: absolute; left: 0; color: #7c3aed; font-weight: bold; }
  .project-item h3 { font-size: 11pt; }
  .project-desc { font-size: 10pt; color: #3f3f46; }
  .tech-stack { font-size: 9pt; color: #7c3aed; font-weight: 600; }
  .generated { color: #a1a1aa; }
  .score-row { color: #71717a; }`,
  minimal: `
  body { font-family: Helvetica, Arial, sans-serif; font-size: 11pt; line-height: 1.6; color: #111111; background: #fff; max-width: 8.5in; margin: 0 auto; padding: 0.7in 0.85in; }
  h1 { font-size: 19pt; color: #111111; font-weight: 400; margin-bottom: 4pt; }
  h2 { font-size: 10.5pt; text-transform: uppercase; letter-spacing: 2.5pt; color: #525252; margin-top: 20pt; margin-bottom: 10pt; }
  h3 { font-size: 11.5pt; color: #111111; margin-bottom: 2pt; }
  .summary { font-size: 10.5pt; color: #404040; }
  .skills-container { display: block; }
  .skill { font-size: 10.5pt; color: #262626; font-weight: 400; }
  .skill::after { content: ', '; }
  .skill:last-child::after { content: ''; }
  .meta, .location { font-size: 9.5pt; color: #737373; }
  .bullets li { font-size: 10.5pt; }
  .bullets li::before { content: '-'; position: absolute; left: 0; color: #737373; }
  .project-item h3 { font-size: 11pt; }
  .project-desc { font-size: 10pt; color: #404040; }
  .tech-stack { font-size: 9pt; color: #737373; }
  .generated { color: #a3a3a3; }
  .score-row { color: #737373; }
  .score-badge { border: 1px solid #d4d4d4; }`,
  professional: `
  body { font-family: Georgia, 'Times New Roman', serif; font-size: 11pt; line-height: 1.5; color: #1f2937; background: #fff; max-width: 8.5in; margin: 0 auto; padding: 0.6in 0.8in; }
  h1 { font-size: 20pt; color: #1e3a5f; margin-bottom: 2pt; }
  h2 { font-size: 12.5pt; text-transform: uppercase; letter-spacing: 1pt; color: #1e3a5f; border-bottom: 1.5px solid #1e3a5f; padding-bottom: 4px; margin-top: 16pt; margin-bottom: 10pt; }
  h3 { font-size: 12pt; color: #111827; margin-bottom: 3pt; }
  .summary { font-size: 10.5pt; color: #374151; }
  .skills-container { display: block; }
  .skill { font-size: 10.5pt; color: #1e3a5f; font-weight: 600; }
  .skill::after { content: '  |  '; color: #9ca3af; font-weight: 400; }
  .skill:last-child::after { content: ''; }
  .meta, .location { font-size: 9.5pt; color: #6b7280; font-style: italic; }
  .bullets li { font-size: 10.5pt; line-height: 1.45; }
  .bullets li::before { content: '\\2022'; position: absolute; left: 0; color: #1e3a5f; }
  .project-item h3 { font-size: 11pt; }
  .project-desc { font-size: 10pt; color: #374151; }
  .tech-stack { font-size: 9pt; color: #1e3a5f; }
  .generated { color: #9ca3af; }
  .score-row { color: #6b7280; }`,
  compact: `
  body { font-family: 'Segoe UI', -apple-system, sans-serif; font-size: 9.5pt; line-height: 1.4; color: #1a1a2e; background: #fff; max-width: 8.5in; margin: 0 auto; padding: 0.4in 0.55in; }
  h1 { font-size: 17pt; color: #0f766e; margin-bottom: 2pt; }
  h2 { font-size: 11pt; text-transform: uppercase; letter-spacing: 1.5pt; color: #134e4a; border-bottom: 2px solid #0f766e; padding-bottom: 3px; margin-top: 10pt; margin-bottom: 6pt; }
  h3 { font-size: 10.5pt; color: #111827; margin-bottom: 2pt; }
  .summary { font-size: 9.5pt; color: #374151; margin-bottom: 8pt; }
  .skill { display: inline-block; padding: 2px 7px; font-size: 8.5pt; background: #f0fdfa; color: #0f766e; border-radius: 4px; border: 1px solid #99f6e4; font-weight: 500; }
  .meta, .location { font-size: 8.5pt; color: #6b7280; }
  .bullets li { font-size: 9.5pt; margin-bottom: 2pt; }
  .bullets li::before { content: '\\25B8'; position: absolute; left: 0; color: #0f766e; font-weight: bold; }
  .section-block, .project-item { margin-bottom: 7pt; }
  .project-item h3 { font-size: 10pt; }
  .project-desc { font-size: 9pt; color: #374151; }
  .tech-stack { font-size: 8.5pt; color: #6b7280; }
  .generated { color: #9ca3af; }
  .score-row { color: #6b7280; margin-bottom: 8pt; }`,
};

export function buildResumeHTML(resume: IResume, templateId?: unknown): string {
  const id = resolveResumeTemplateId(templateId ?? resume.templateId);
  const experience = experienceHTML(resume);
  const projects = projectsHTML(resume);
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<title>${escapeHtml(resume.versionLabel || "Resume")}</title>
<style>
${BASE_CSS}
${TEMPLATE_CSS[id]}
</style>
</head>
<body class="template-${id}" data-template="${id}">

<div class="masthead">
  <h1>JobTailor Resume</h1>
  <span class="generated">Generated: ${new Date().toLocaleDateString()}</span>
</div>

${resume.tailoredSummary ? `<p class="summary">${escapeHtml(resume.tailoredSummary)}</p>` : ""}

${scoreHTML(resume)}

<h2>Skills</h2>
<div class="skills-container">${skillsHTML(resume)}</div>

${experience ? "<h2>Experience</h2>" + experience : ""}

${projects ? "<h2>Projects</h2>" + projects : ""}

</body>
</html>`;
}

export interface CoverLetterRenderMeta {
  companyName?: string;
  jobTitle?: string;
}

/**
 * Render a cover letter (#5) through the same template CSS family as
 * resumes (#4): identical typography/spacing per template, letter-shaped
 * body (paragraphs in dressing order). All letter text is escaped.
 */
export function buildCoverLetterHTML(
  letter: string,
  templateId: unknown,
  meta: CoverLetterRenderMeta = {},
): string {
  const id = resolveResumeTemplateId(templateId);
  const title = meta.jobTitle?.trim();
  const company = meta.companyName?.trim();
  const metaText =
    title && company ? `${title} at ${company}` : title || company || "";
  const paragraphs = (letter || "")
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p>${escapeHtml(p).replace(/\n/g, "<br/>")}</p>`)
    .join("\n");
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<title>Cover Letter</title>
<style>
${BASE_CSS}
${TEMPLATE_CSS[id]}
</style>
</head>
<body class="template-${id}" data-template="${id}">

<div class="masthead">
  <h1>Cover Letter</h1>
  <span class="generated">Generated: ${new Date().toLocaleDateString()}</span>
</div>

${metaText ? `<p class="letter-meta">${escapeHtml(metaText)}</p>` : ""}

<div class="letter-body">
${paragraphs}
</div>

</body>
</html>`;
}
