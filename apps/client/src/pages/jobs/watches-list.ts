interface WatchesResponse<T> {
  data?: {
    watches?: T[];
  } | null;
}

/**
 * JobsPage watches-list extraction. Pure helper: watches response in,
 * watches array out. Verbatim logic from the page's `watches`
 * derivation (`watchesRes?.data?.watches || []`). Generic so the call
 * site keeps its own watch shape — mirrors resolveSearchJobsList
 * (one fallback per list, no shared generic runtime). No state, no
 * effects.
 */
export function resolveWatchesList<T>(
  watchesRes: WatchesResponse<T> | null | undefined,
): T[] {
  return watchesRes?.data?.watches || [];
}
