/**
 * JobsPage watch-delete extraction. Pure helper: watch id in, DELETE
 * endpoint out. Verbatim template from the page's
 * deleteWatchMutation. Mirrors buildAlertReadUrl /
 * buildSavedSearchDeleteUrl. No network, no state.
 */
export function buildWatchDeleteUrl(id: string): string {
  return `/search/watches/${id}`;
}
