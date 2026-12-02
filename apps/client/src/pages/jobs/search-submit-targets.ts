export interface SearchSubmitTargets {
  submittedQuery: string;
  submittedLocation: string;
  globalPage: number;
}

/**
 * JobsPage search-submit extraction. Pure helpers: form inputs in,
 * submitted state out. Verbatim logic from the page's onSearch
 * (mirror inputs, reset page to 1) and showSaveSearch derivation
 * (visible when a query or location is submitted). No state, no effects.
 */
export function resolveSearchSubmitTargets(
  globalSearchInput: string,
  globalLocationInput: string,
): SearchSubmitTargets {
  return {
    submittedQuery: globalSearchInput,
    submittedLocation: globalLocationInput,
    globalPage: 1,
  };
}

export function shouldShowSaveSearch(
  submittedQuery: string,
  submittedLocation: string,
): boolean {
  return Boolean(submittedQuery || submittedLocation);
}
