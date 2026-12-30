export function splitCoverLetterParagraphs(
  text: string | undefined | null,
): string[] {
  if (!text) return [];
  return text
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);
}

export function coverLetterPath(applicationId: string): string {
  return `/applications/${applicationId}/cover-letter`;
}

export function coverLetterPdfPath(applicationId: string): string {
  return `/applications/${applicationId}/cover-letter/pdf`;
}
