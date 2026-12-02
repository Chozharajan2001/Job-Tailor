export interface SearchJobLike {
  _id?: string;
}

export interface SearchClickPayload {
  canonicalJobId: string;
}

/**
 * JobsPage search-click extraction. Pure helper: viewed job in,
 * analytics click payload or null out. Verbatim guard from the page's
 * handleViewSearchJob (missing job or missing id means nothing to
 * track). No state, no network.
 */
export function buildSearchClickPayload(
  job: SearchJobLike | null | undefined,
): SearchClickPayload | null {
  const canonicalJobId = job?._id;
  if (!canonicalJobId) return null;
  return { canonicalJobId };
}
