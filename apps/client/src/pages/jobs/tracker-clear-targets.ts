export interface TrackerClearTargets {
  searchQuery: string;
  statusFilter: string;
  workTypeFilter: string;
}

/**
 * JobsPage tracker-clear extraction. Pure helper: no input, default
 * filter state out. Verbatim logic from the page's TrackerWorkspace
 * onClearFilters (search blank, both filters to "all"). No state, no
 * effects — the page applies the three targets to its setters.
 */
export function resolveTrackerClearTargets(): TrackerClearTargets {
  return {
    searchQuery: "",
    statusFilter: "all",
    workTypeFilter: "all",
  };
}
