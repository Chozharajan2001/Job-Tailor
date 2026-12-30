import { describe, expect, it } from "vitest";
import {
  coverLetterPath,
  coverLetterPdfPath,
  splitCoverLetterParagraphs,
} from "../utils/coverLetter";

describe("cover letter utils (#5)", () => {
  it("splits paragraphs on blank lines, trimming and dropping empties", () => {
    expect(
      splitCoverLetterParagraphs("Dear team,\n\nBody one.\n\n\nBody two.\n"),
    ).toEqual(["Dear team,", "Body one.", "Body two."]);
  });

  it("returns no paragraphs for empty input", () => {
    expect(splitCoverLetterParagraphs(undefined)).toEqual([]);
    expect(splitCoverLetterParagraphs(null)).toEqual([]);
    expect(splitCoverLetterParagraphs("  \n\n ")).toEqual([]);
  });

  it("builds the generate/update and PDF paths", () => {
    expect(coverLetterPath("abc123")).toBe("/applications/abc123/cover-letter");
    expect(coverLetterPdfPath("abc123")).toBe(
      "/applications/abc123/cover-letter/pdf",
    );
  });
});
