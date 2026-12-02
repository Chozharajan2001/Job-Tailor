export interface TrackerSearchClearTargets {
  searchQuery: string;
}

/**
 * JobsPage tracker-search-clear extraction. Pure helper: no input,
 * search clear out. Verbatim logic from the page's TrackerWorkspace
 * onClearSearch (search blank only). Distinct from
 * resolveTrackerClearTargets, which resets search + both filters —
 * this site clears only the text query. No state, no effects.
 */
export function resolveTrackerSearchClearTargets(): TrackerSearchClearTargets {
  return {
    searchQuery: "",
  };
}
