export interface SavedSearchLike {
  query?: string;
  filters?: {
    location?: string;
    workType?: string;
  };
}

export interface SavedSearchTargets {
  globalSearchInput: string;
  globalLocationInput: string;
  globalWorkType: string;
  submittedQuery: string;
  submittedLocation: string;
  globalPage: number;
}

/**
 * JobsPage saved-search extraction. Pure helper: saved search in,
 * global form + submitted state out. Verbatim logic from the page's
 * onRunSavedSearch (empty-string defaults, workType falls back to
 * "all", page resets to 1). No state, no effects.
 */
export function resolveSavedSearchTargets(
  s: SavedSearchLike,
): SavedSearchTargets {
  return {
    globalSearchInput: s.query || "",
    globalLocationInput: s.filters?.location || "",
    globalWorkType: s.filters?.workType || "all",
    submittedQuery: s.query || "",
    submittedLocation: s.filters?.location || "",
    globalPage: 1,
  };
}
