# 0003 - DOCX-preserving tailoring stack

Status: Accepted (spike passed 2026-12-30, built in #17).

## Context

Tailoring re-renders resumes in our own templates (#4), discarding the
user's Word design - the largest remaining gap vs tools that edit the
user's document in place. A DOCX is a zip of XML parts; preserving
design means changing only text nodes and carrying every other part
(styles, numbering, media, relationships) through untouched.

## Decision

- Stack: `pizzip` (zip) + `fast-xml-parser` in preserveOrder mode
  (`apps/server/src/services/docx-tailor.service.ts`). Both pure JS -
  no install scripts, which repo policy blocks. `mammoth` was rejected
  (read-only, lossy on formatting); `docxtemplater` was unnecessary
  because we replace whole-paragraph text, not template tags.
- Fidelity criterion (spike-proven on synthetic fixtures with photo,
  tables, hyperlinks, styled headings and run-split words): rendered
  output differs from master ONLY in `w:t` text of mapped paragraphs;
  the parsed tree with `w:t` contents blanked is identical, and every
  other zip part is byte-identical. The master buffer is only read.
- Paragraph -> section mapping is deterministic: heading style
  (Heading\*/Title) or known section titles; summary = first content
  paragraph (with a no-Summary-heading fallback); skills region first
  paragraph gets the joined ranked skills, later ones cleared;
  experience bullet paragraphs matched to structured bullets by
  normalized text, ranked texts assigned across matched slots,
  unmatched bullet paragraphs blanked (tailor-dropped), unmatched
  structured bullets skipped; project paragraphs matched by name
  containment.

## Consequences / known limitations

- Headers/footers are not edited in v1 (inventory covers body+tables).
- Hyperlink text relocates to the paragraph's first run when the
  paragraph is rewritten (hyperlink element survives, link target kept).
- Paragraphs with no w:t run are skipped - no run structure invented.
- Ashby compensation is text-only and CanonicalJob.salaryRange is
  numeric, so it stays unmapped (see residual cleanup).
- Storage mirrors the PDF paths: master upload requires Cloudinary
  (raw format `docx`); tailored downloads fall back to a data URL when
  Cloudinary is unconfigured. Rendering happens at download time from
  the resume's current sections, so #18 review decisions compose.
- AI wording edits over runs are a follow-up behind the same
  paragraph-inventory interface; v1 replacements are deterministic
  from the ranked structured sections.
