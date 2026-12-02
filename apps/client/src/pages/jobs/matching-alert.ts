export interface AlertLike {
  _id: string;
  canonicalJobId?: { _id?: string } | null;
}

/**
 * JobsPage alert-match extraction. Pure helper: alerts + job id in,
 * matching alert or undefined out. Verbatim logic from the page's
 * onImportFeedJob (match on canonicalJobId._id). No state, no effects.
 */
export function findMatchingAlert<T extends AlertLike>(
  alerts: T[],
  jobId: string,
): T | undefined {
  if (!jobId) return undefined;
  return alerts.find((a) => a.canonicalJobId?._id === jobId);
}
