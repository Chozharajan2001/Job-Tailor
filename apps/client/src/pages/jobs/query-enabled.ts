/**
 * JobsPage query-gating extraction. Pure helpers: tab state in, enabled
 * flag out. Verbatim logic from the page's seven useQuery enabled
 * props (global-scope queries run on the global tab; feed additionally
 * requires the feed sub-tab; analytics additionally requires the
 * quality sub-tab). No fetching, no state.
 */
export function isGlobalSearchActive(activeSearchTab: string): boolean {
  return activeSearchTab === "global";
}

export function isFeedQueryEnabled(
  activeSearchTab: string,
  globalSubTab: string,
): boolean {
  return activeSearchTab === "global" && globalSubTab === "feed";
}

export function isQualityQueryEnabled(
  activeSearchTab: string,
  globalSubTab: string,
): boolean {
  return activeSearchTab === "global" && globalSubTab === "quality";
}
