/**
 * JobsPage saved-search-delete extraction. Pure helper: saved-search id
 * in, DELETE endpoint out. Verbatim template from the page's
 * deleteSavedSearchMutation. Mirrors buildAlertReadUrl. No network,
 * no state.
 */
export function buildSavedSearchDeleteUrl(id: string): string {
  return `/search/saved/${id}`;
}
