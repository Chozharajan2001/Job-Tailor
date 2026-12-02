/**
 * JobsPage feed query-key extraction. Pure helper: feed page in,
 * react-query key out. Verbatim elements from the page's job-feed
 * useQuery (scope tag plus page). Pairs with buildFeedUrl the way
 * buildGlobalSearchQueryKey pairs with buildGlobalSearchUrl. No
 * fetching, no state.
 */
export function buildFeedQueryKey(feedPage: number): Array<string | number> {
  return ["job-feed", feedPage];
}
