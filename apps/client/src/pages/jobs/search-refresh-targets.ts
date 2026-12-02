export type SearchSubTab = "search" | "feed" | "quality";

export interface SearchRefreshTargets {
  refetchFeed: boolean;
  refetchAnalytics: boolean;
}

/**
 * JobsPage search-refresh extraction. Pure helper: active sub-tab in,
 * conditional refetch flags out. Verbatim logic shared by the
 * submitFeedback and runCleanup onSuccess handlers (search always
 * refetches at the call site; feed refreshes on the feed tab,
 * analytics on the quality tab). No network, no state.
 */
export function resolveSearchRefreshTargets(
  globalSubTab: SearchSubTab,
): SearchRefreshTargets {
  return {
    refetchFeed: globalSubTab === "feed",
    refetchAnalytics: globalSubTab === "quality",
  };
}
