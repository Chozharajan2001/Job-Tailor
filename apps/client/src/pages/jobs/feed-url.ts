/**
 * JobsPage feed-URL extraction. Pure helper: feed page in, /search/feed
 * URL out. Verbatim template from the page's job-feed queryFn (page
 * interpolated, limit fixed at 15). No fetching, no state.
 */
export function buildFeedUrl(feedPage: number): string {
  return `/search/feed?page=${feedPage}&limit=15`;
}
