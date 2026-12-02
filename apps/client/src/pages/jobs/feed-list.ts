interface FeedResponse<T> {
  data?: {
    feed?: T[];
  } | null;
}

/**
 * JobsPage feed-list extraction. Pure helper: curated feed response
 * in, feed array out. Verbatim logic from the page's `feedJobs`
 * derivation (`feedRes?.data?.feed || []`). Generic so the call site
 * keeps its own feed shape — mirrors resolveWatchesList /
 * resolveSearchJobsList (one fallback per list, no shared generic
 * runtime). No state, no effects.
 */
export function resolveFeedList<T>(
  feedRes: FeedResponse<T> | null | undefined,
): T[] {
  return feedRes?.data?.feed || [];
}
