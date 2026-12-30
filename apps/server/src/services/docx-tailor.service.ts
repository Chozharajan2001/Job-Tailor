/**
 * DOCX design-preserving tailoring (#17).
 *
 * A DOCX is a zip of XML parts. This service rewrites ONLY the text
 * nodes (w:t) of mapped body/table paragraphs in word/document.xml:
 * every other part - styles, numbering, media, relationships - is
 * carried through byte-identical, and the document tree outside the
 * mapped paragraphs' text is structurally unchanged. Fonts, photo,
 * colours and layout therefore survive by construction.
 *
 * Stack (ADR 0003): pizzip for the zip, fast-xml-parser in
 * preserveOrder mode for the tree. Both pure JS (no install scripts).
 *
 * Paragraph -> section mapping is deterministic:
 * - headings by style (HeadingN / Title) or known section titles
 * - summary: first content paragraph under a Summary heading (or the
 *   first non-contact paragraph before Skills when no such heading)
 * - skills: paragraphs under the Skills heading (first gets the joined
 *   ranked skills, the rest are cleared)
 * - bullets: experience paragraphs matched to structured bullets by
 *   normalized text; ranked texts are assigned across the matched
 *   slots in document order, excess matched slots are cleared,
 *   structured bullets with no master paragraph are skipped
 * - projects: paragraphs under Projects containing the project name
 *
 * Known v1 limitations (documented, not silent): headers/footers are
 * not edited; hyperlink text relocates to the paragraph's first run
 * when a paragraph is rewritten; paragraphs with no w:t run are
 * skipped (no run structure is invented).
 */
import PizZip from "pizzip";
import { XMLParser, XMLBuilder } from "fast-xml-parser";

export type DocxSection =
  | "summary"
  | "skills"
  | "experience"
  | "projects"
  | "education"
  | "masthead"
  | "other";

export interface DocxParagraphInfo {
  /** Stable position in document order (body + table paragraphs). */
  index: number;
  text: string;
  styleId: string;
  isHeading: boolean;
  isBullet: boolean;
  hasHyperlink: boolean;
  section: DocxSection;
}

type XmlNode = Record<string, unknown>;

const parser = new XMLParser({
  preserveOrder: true,
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: false,
});

const builder = new XMLBuilder({
  preserveOrder: true,
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  format: false,
});

function tagOf(node: XmlNode): string | undefined {
  return Object.keys(node).find((k) => k !== ":@");
}

function childrenOf(node: XmlNode, tag: string): XmlNode[] {
  const value = node[tag];
  return Array.isArray(value) ? (value as XmlNode[]) : [];
}

function walk(nodes: unknown[], visit: (node: XmlNode, tag: string) => void) {
  for (const raw of nodes) {
    if (!raw || typeof raw !== "object") continue;
    const node = raw as XmlNode;
    const tag = tagOf(node);
    if (!tag || tag === "#text") continue;
    visit(node, tag);
    walk(childrenOf(node, tag), visit);
  }
}

function textOfParagraph(pNode: XmlNode): string {
  let text = "";
  walk(childrenOf(pNode, "w:p"), (node, tag) => {
    if (tag !== "w:t") return;
    for (const child of childrenOf(node, tag)) {
      const value = child["#text"];
      if (typeof value === "string") text += value;
    }
  });
  return text;
}

function styleOfParagraph(pNode: XmlNode): string {
  let styleId = "";
  walk(childrenOf(pNode, "w:p"), (node, tag) => {
    if (tag !== "w:pStyle") return;
    const attrs = (node[":@"] ?? {}) as Record<string, unknown>;
    const val = attrs["@_w:val"];
    if (typeof val === "string") styleId = val;
  });
  return styleId;
}

function hasNumbering(pNode: XmlNode): boolean {
  let found = false;
  walk(childrenOf(pNode, "w:p"), (node, tag) => {
    if (tag === "w:numPr") found = true;
  });
  return found;
}

function hasHyperlink(pNode: XmlNode): boolean {
  let found = false;
  walk(childrenOf(pNode, "w:p"), (node, tag) => {
    if (tag === "w:hyperlink") found = true;
  });
  return found;
}

const SECTION_TITLES: Array<[RegExp, DocxSection]> = [
  [/^summary$/i, "summary"],
  [/^skills?(\b|&|and\b).*$/i, "skills"],
  [
    /^(experience|work experience|employment|professional experience)$/i,
    "experience",
  ],
  [/^projects?$/i, "projects"],
  [/^education$/i, "education"],
];

function sectionTitleOf(text: string): DocxSection | undefined {
  const trimmed = text.trim();
  if (trimmed.length > 60) return undefined;
  for (const [pattern, section] of SECTION_TITLES) {
    if (pattern.test(trimmed)) return section;
  }
  return undefined;
}

interface CollectedParagraph extends DocxParagraphInfo {
  node: XmlNode;
}

function collectParagraphs(tree: unknown[]): CollectedParagraph[] {
  const paragraphs: CollectedParagraph[] = [];
  let currentSection: DocxSection = "masthead";
  let sawSummaryHeading = false;

  walk(tree as XmlNode[], (node, tag) => {
    if (tag !== "w:p") return;
    const text = textOfParagraph(node);
    const styleId = styleOfParagraph(node);
    const titled = sectionTitleOf(text);
    const isHeading = /heading|title/i.test(styleId) || titled !== undefined;

    if (isHeading) {
      currentSection = titled ?? "other";
      if (titled === "summary") sawSummaryHeading = true;
    }

    paragraphs.push({
      node,
      index: paragraphs.length,
      text,
      styleId,
      isHeading,
      isBullet: hasNumbering(node),
      hasHyperlink: hasHyperlink(node),
      section: isHeading ? "other" : currentSection,
    });
  });

  if (!sawSummaryHeading) {
    const firstSkills = paragraphs.findIndex(
      (p) =>
        p.isHeading &&
        p.section === "other" &&
        sectionTitleOf(p.text) === "skills",
    );
    const limit = firstSkills === -1 ? paragraphs.length : firstSkills;
    const candidate = paragraphs
      .slice(0, limit)
      .find(
        (p) =>
          !p.isHeading &&
          p.text.length > 20 &&
          !p.text.includes("@") &&
          !/https?:\/\//i.test(p.text),
      );
    if (candidate) candidate.section = "summary";
  }

  return paragraphs;
}

function setParagraphText(pNode: XmlNode, newText: string): boolean {
  const textNodes: XmlNode[] = [];
  walk(childrenOf(pNode, "w:p"), (node, tag) => {
    if (tag === "w:t") textNodes.push(node);
  });
  const first = textNodes[0];
  if (!first) return false;
  const firstChildren = childrenOf(first, "w:t");
  if (firstChildren.length === 0) {
    first["w:t"] = [{ "#text": newText }];
  } else {
    firstChildren[0]["#text"] = newText;
  }
  for (const extra of textNodes.slice(1)) {
    const children = childrenOf(extra, "w:t");
    if (children[0]) children[0]["#text"] = "";
  }
  return true;
}

export function readDocxDocumentXml(buffer: Buffer): string {
  const zip = new PizZip(buffer);
  const part = zip.files["word/document.xml"];
  if (!part) {
    throw new Error("Invalid DOCX: missing word/document.xml");
  }
  return part.asText();
}

export function parseDocxParagraphs(xml: string): DocxParagraphInfo[] {
  const tree = parser.parse(xml) as unknown[];
  return collectParagraphs(tree).map(({ node: _node, ...info }) => info);
}

/** Plain text of every paragraph in document order (profile parse input). */
export function extractDocxText(xml: string): string {
  return parseDocxParagraphs(xml)
    .map((p) => p.text)
    .filter((t) => t.trim().length > 0)
    .join("\n");
}

function normalizeForMatch(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

interface StructuredSections {
  summary: string;
  skills: Array<{ name: string }>;
  experience: Array<{ bullets?: Array<{ id: string; text: string }> }>;
  projects: Array<{ name: string; description?: string }>;
}

/**
 * Render a tailored DOCX: apply the structured sections onto the
 * master document's paragraphs, changing only w:t text. Returns the
 * master buffer unchanged when nothing maps.
 */
export async function renderTailoredDocx(
  masterBuffer: Buffer,
  sections: StructuredSections,
): Promise<Buffer> {
  const zip = new PizZip(masterBuffer);
  const docPart = zip.files["word/document.xml"];
  if (!docPart) {
    throw new Error("Invalid DOCX: missing word/document.xml");
  }
  const xml = docPart.asText();
  const tree = parser.parse(xml) as XmlNode[];
  const paragraphs = collectParagraphs(tree);
  const replacements = new Map<number, string>();

  // Nothing structured to apply: return the master byte-identical
  // rather than blanking bullets that were never mapped.
  const hasAnyContent =
    sections.summary.length > 0 ||
    sections.skills.length > 0 ||
    sections.experience.some((e) => (e.bullets ?? []).length > 0) ||
    sections.projects.length > 0;
  if (!hasAnyContent) return masterBuffer;

  const bySection = (section: DocxSection) =>
    paragraphs.filter((p) => !p.isHeading && p.section === section);

  // Summary
  const summaryPara = bySection("summary")[0];
  if (summaryPara && sections.summary) {
    replacements.set(summaryPara.index, sections.summary);
  }

  // Skills: first paragraph gets the joined ranked list, rest cleared.
  const skillParas = bySection("skills");
  if (skillParas.length > 0 && sections.skills.length > 0) {
    replacements.set(
      skillParas[0].index,
      sections.skills.map((s) => s.name).join(", "),
    );
    for (const para of skillParas.slice(1)) replacements.set(para.index, "");
  }

  // Bullets: matched slots in document order receive the ranked
  // structured bullet texts in order; excess matched slots cleared.
  const structuredBullets = sections.experience.flatMap((e) => e.bullets ?? []);
  const structuredByNormalized = new Map(
    structuredBullets.map((b) => [normalizeForMatch(b.text), b]),
  );
  const matchedBulletParas = bySection("experience").filter((p) =>
    structuredByNormalized.has(normalizeForMatch(p.text)),
  );
  const orderedStructuredTexts = structuredBullets
    .filter((b) => {
      const norm = normalizeForMatch(b.text);
      const para = matchedBulletParas.find(
        (p) => normalizeForMatch(p.text) === norm,
      );
      return para !== undefined;
    })
    .map((b) => b.text);
  matchedBulletParas.forEach((para, i) => {
    replacements.set(para.index, orderedStructuredTexts[i] ?? "");
  });
  // Tailor-dropped bullets: unmatched BULLET paragraphs are blanked so
  // the DOCX mirrors the structured selection. Non-bullet paragraphs
  // (intro lines, table cells) are never blanked by this rule.
  const matchedIndexes = new Set(matchedBulletParas.map((p) => p.index));
  for (const para of bySection("experience")) {
    if (para.isBullet && !matchedIndexes.has(para.index)) {
      replacements.set(para.index, "");
    }
  }

  // Projects: paragraph naming the project gets "Name - description".
  const projectParas = bySection("projects");
  for (const project of sections.projects) {
    const para = projectParas.find((p) =>
      normalizeForMatch(p.text).includes(normalizeForMatch(project.name)),
    );
    if (para && !replacements.has(para.index)) {
      replacements.set(
        para.index,
        project.description
          ? `${project.name} - ${project.description}`
          : project.name,
      );
    }
  }

  if (replacements.size === 0) return masterBuffer;

  for (const [index, text] of replacements) {
    const para = paragraphs[index];
    if (para) setParagraphText(para.node, text);
  }

  zip.file("word/document.xml", builder.build(tree));
  return zip.generate({
    type: "nodebuffer",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });
}

/**
 * Fetch our own stored master DOCX. URLs reaching here come from rows
 * this server wrote at upload time (docxUrl is excluded from the
 * client update allowlist), so the fetch is server-trusted; timeout
 * and a hard size cap still apply.
 */
export async function fetchMasterDocx(url: string): Promise<Buffer> {
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) {
    throw new Error(`Master DOCX fetch failed: HTTP ${res.status}`);
  }
  const buffer = Buffer.from(await res.arrayBuffer());
  if (buffer.length > 10 * 1024 * 1024) {
    throw new Error("Master DOCX exceeds the 10MB limit.");
  }
  return buffer;
}
