import { describe, it, expect } from "vitest";
import PizZip from "pizzip";
import { XMLParser } from "fast-xml-parser";
import {
  parseDocxParagraphs,
  extractDocxText,
  renderTailoredDocx,
  readDocxDocumentXml,
  fetchMasterDocx,
  hasZipMagic,
  DocxXmlTooLargeError,
  MAX_DOCX_XML_BYTES,
  MAX_MASTER_DOCX_BYTES,
} from "../services/docx-tailor.service.js";

/**
 * DOCX fidelity spike/fixtures (#17): synthetic DOCX built in-test
 * (photo part, table, hyperlink, run-split words, styled headings).
 * The contract: rendering changes ONLY w:t text in mapped paragraphs;
 * every other zip part is byte-identical and the document tree with
 * w:t contents blanked is identical before/after.
 */

const DOCUMENT_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><w:body>
<w:p><w:pPr><w:pStyle w:val="Title"/></w:pPr><w:r><w:t>Alex Doe</w:t></w:r></w:p>
<w:p><w:r><w:t>alex@example.com | github.com/alex</w:t></w:r></w:p>
<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Summary</w:t></w:r></w:p>
<w:p><w:r><w:t>Built dash</w:t></w:r><w:r><w:t>boards with Re</w:t></w:r><w:r><w:t>act</w:t></w:r></w:p>
<w:p><w:pPr><w:pStyle w:val="Heading2"/></w:pPr><w:r><w:t>Skills</w:t></w:r></w:p>
<w:p><w:r><w:t>CSS, HTML</w:t></w:r></w:p>
<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Experience</w:t></w:r></w:p>
<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr><w:r><w:t>Wrote documentation</w:t></w:r></w:p>
<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr><w:r><w:t>Built React dashboards</w:t></w:r></w:p>
<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr><w:r><w:t>Led a migration</w:t></w:r></w:p>
<w:tbl><w:tr><w:tc><w:p><w:r><w:t>Table cell note</w:t></w:r></w:p></w:tc></w:tr></w:tbl>
<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Projects</w:t></w:r></w:p>
<w:p><w:hyperlink r:id="rId5"><w:r><w:t>CoolApp</w:t></w:r></w:hyperlink><w:r><w:t xml:space="preserve"> - neat app</w:t></w:r></w:p>
<w:p><w:r><w:drawing><wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><a:graphic><a:graphicData><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:blipFill><a:blip r:embed="rId6"/></pic:blipFill></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>
</w:body></w:document>`;

const CONTENT_TYPES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`;

const RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`;

const DOC_RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId5" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://example.com/coolapp" TargetMode="External"/><Relationship Id="rId6" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image1.png"/></Relationships>`;

async function buildFixtureDocx(): Promise<Buffer> {
  const zip = new PizZip();
  zip.file("[Content_Types].xml", CONTENT_TYPES);
  zip.file("_rels/.rels", RELS);
  zip.file("word/document.xml", DOCUMENT_XML);
  zip.file("word/_rels/document.xml.rels", DOC_RELS);
  zip.file(
    "word/styles.xml",
    `<?xml version="1.0"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"></w:styles>`,
  );
  zip.file(
    "word/numbering.xml",
    `<?xml version="1.0"?><w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"></w:numbering>`,
  );
  zip.file(
    "word/media/image1.png",
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]),
  );
  return zip.generate({
    type: "nodebuffer",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });
}

function blankTextNodes(xml: string): string {
  // Semantic compare: parse both sides identically, blank every w:t
  // text, and drop whitespace-only text nodes between elements
  // (builder serialization cosmetics carry no content). What Word
  // renders from is tags + attributes + non-whitespace text.
  const parser = new XMLParser({
    preserveOrder: true,
    ignoreAttributes: false,
    attributeNamePrefix: "@_",
    parseTagValue: false,
    parseAttributeValue: false,
    trimValues: false,
  });
  const clean = (nodes: unknown[], inText: boolean): unknown[] => {
    const out: unknown[] = [];
    for (const raw of nodes) {
      if (!raw || typeof raw !== "object") continue;
      const node = raw as Record<string, unknown>;
      const tag = Object.keys(node).find((k) => k !== ":@");
      if (!tag) continue;
      if (tag === "#text") {
        const value = node["#text"];
        if (inText) out.push({ "#text": "" });
        else if (typeof value === "string" && value.trim() !== "")
          out.push(node);
        continue;
      }
      out.push({
        ...node,
        // w:t normalized: builder may drop empty text children, which
        // is semantically identical - force one blank text child.
        [tag]:
          tag === "w:t"
            ? [{ "#text": "" }]
            : clean(node[tag] as unknown[], false),
      });
    }
    return out;
  };
  return JSON.stringify(clean(parser.parse(xml) as unknown[], false));
}

describe("DOCX inventory (#17 spike)", () => {
  it("classifies sections, joins run-split text, sees tables and hyperlinks", async () => {
    const zip = new PizZip(await buildFixtureDocx());
    const xml = await zip.files["word/document.xml"].asText();
    const paras = parseDocxParagraphs(xml);

    const byText = (t: string) => paras.find((p) => p.text === t);
    expect(byText("Built dashboards with React")?.section).toBe("summary");
    expect(byText("CSS, HTML")?.section).toBe("skills");
    expect(byText("Wrote documentation")?.section).toBe("experience");
    expect(byText("Wrote documentation")?.isBullet).toBe(true);
    expect(byText("Table cell note")?.section).toBe("experience");
    expect(byText("CoolApp - neat app")?.hasHyperlink).toBe(true);
    expect(byText("Alex Doe")?.isHeading).toBe(true);

    const text = extractDocxText(xml);
    expect(text).toContain("Built dashboards with React");
    expect(text).toContain("Table cell note");
  });
});

describe("DOCX tailored render fidelity (#17 spike)", () => {
  it("changes only mapped w:t text; every other part byte-identical", async () => {
    const master = await buildFixtureDocx();
    const tailored = await renderTailoredDocx(master, {
      summary: "React engineer who shipped dashboards.",
      skills: [{ name: "React" }, { name: "TypeScript" }, { name: "CSS" }],
      experience: [
        {
          bullets: [
            { id: "b2", text: "Built React dashboards" },
            { id: "b1", text: "Wrote documentation" },
          ],
        },
      ],
      projects: [{ name: "CoolApp", description: "Neat app" }],
    });

    const before = new PizZip(master);
    const after = new PizZip(tailored);
    for (const name of Object.keys(before.files)) {
      if (name === "word/document.xml") continue;
      expect(
        after.files[name]
          ?.asNodeBuffer()
          .equals(before.files[name].asNodeBuffer()),
        `part ${name} must be byte-identical`,
      ).toBe(true);
    }

    const beforeXml = await before.files["word/document.xml"].asText();
    const afterXml = await after.files["word/document.xml"].asText();
    expect(blankTextNodes(afterXml)).toBe(blankTextNodes(beforeXml));

    const paras = parseDocxParagraphs(afterXml);
    const byText = (t: string) => paras.find((p) => p.text === t);
    expect(byText("React engineer who shipped dashboards.")).toBeDefined();
    expect(byText("React, TypeScript, CSS")).toBeDefined();
    // Ranked order applied across matched slots; dropped bullet blanked.
    const bulletTexts = paras
      .filter((p) => p.section === "experience" && p.isBullet)
      .map((p) => p.text);
    expect(bulletTexts).toEqual([
      "Built React dashboards",
      "Wrote documentation",
      "",
    ]);
    expect(byText("CoolApp - Neat app")).toBeDefined();
    // Untouched content survives.
    expect(byText("Table cell note")).toBeDefined();
    expect(byText("Alex Doe")).toBeDefined();
  });

  it("returns the master unchanged when no sections map", async () => {
    const master = await buildFixtureDocx();
    const out = await renderTailoredDocx(master, {
      summary: "",
      skills: [],
      experience: [],
      projects: [],
    });
    expect(out.equals(master)).toBe(true);
  });
});

describe("AUD-12 DOCX size caps + master fetch", () => {
  async function buildOversizeXmlDocx(): Promise<Buffer> {
    const zip = new PizZip();
    zip.file("[Content_Types].xml", CONTENT_TYPES);
    zip.file(
      "word/document.xml",
      "<w:document><w:body><w:p><w:r><w:t>" +
        "x".repeat(MAX_DOCX_XML_BYTES + 1) +
        "</w:t></w:r></w:p></w:body></w:document>",
    );
    return zip.generate({
      type: "nodebuffer",
      compression: "DEFLATE",
      compressionOptions: { level: 6 },
    });
  }

  it("rejects document.xml above the uncompressed cap with a typed error", async () => {
    const buf = await buildOversizeXmlDocx();
    // Compressed fixture stays tiny - the cap is on inflated XML, not zip size.
    expect(buf.length).toBeLessThan(1024 * 1024);
    expect(() => readDocxDocumentXml(buf)).toThrow(DocxXmlTooLargeError);
    await expect(
      renderTailoredDocx(buf, {
        summary: "anything",
        skills: [],
        experience: [],
        projects: [],
      }),
    ).rejects.toThrow(DocxXmlTooLargeError);
  });

  it("hasZipMagic requires the PK local-file-header signature", async () => {
    expect(hasZipMagic(await buildFixtureDocx())).toBe(true);
    expect(hasZipMagic(Buffer.from("PK\u0005\u0006rest"))).toBe(false);
    expect(hasZipMagic(Buffer.from("not a zip"))).toBe(false);
    expect(hasZipMagic(Buffer.alloc(0))).toBe(false);
  });

  it("fetchMasterDocx decodes the production data-URL form under the cap", async () => {
    const fixture = await buildFixtureDocx();
    const dataUrl =
      "data:application/vnd.openxmlformats-officedocument.wordprocessingml.document;base64," +
      fixture.toString("base64");
    const fetched = await fetchMasterDocx(dataUrl);
    expect(fetched.equals(fixture)).toBe(true);
  });

  it("fetchMasterDocx rejects oversize and non-zip data URLs", async () => {
    const oversize =
      "data:application/vnd.openxmlformats-officedocument.wordprocessingml.document;base64," +
      Buffer.alloc(MAX_MASTER_DOCX_BYTES + 1, 0x50).toString("base64");
    await expect(fetchMasterDocx(oversize)).rejects.toThrow(/exceeds/);

    const notZip =
      "data:application/vnd.openxmlformats-officedocument.wordprocessingml.document;base64," +
      Buffer.from("hello world").toString("base64");
    await expect(fetchMasterDocx(notZip)).rejects.toThrow(/not a valid DOCX/);
  });

  it("fetchMasterDocx gives http(s) no weaker treatment: private hosts and other schemes are refused", async () => {
    await expect(
      fetchMasterDocx("http://127.0.0.1:9/master.docx"),
    ).rejects.toThrow(/private\/internal/i);
    await expect(fetchMasterDocx("file:///etc/passwd")).rejects.toThrow(
      /not allowed|Invalid URL/i,
    );
  });
});
