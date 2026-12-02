interface SavedSearchesResponse<T> {
  data?: {
    savedSearches?: T[];
  } | null;
}

/**
 * JobsPage saved-searches-list extraction. Pure helper: saved
 * searches response in, saved searches array out. Verbatim logic from
 * the page's `savedSearches` derivation
 * (`savedSearchesRes?.data?.savedSearches || []`). Generic so the
 * call site keeps its own shape — mirrors resolveFeedList /
 * resolveWatchesList (one fallback per list, no shared generic
 * runtime). No state, no effects.
 */
export function resolveSavedSearchesList<T>(
  savedSearchesRes: SavedSearchesResponse<T> | null | undefined,
): T[] {
  return savedSearchesRes?.data?.savedSearches || [];
}
