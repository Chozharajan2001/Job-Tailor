export interface SaveSearchOpenTargets {
  showSaveSearchModal: boolean;
}

/**
 * JobsPage save-search-open extraction. Pure helper: no input, modal
 * open out. Verbatim logic from the GlobalSearchFilters onSaveSearch
 * (show the modal). Mirrors resolveSaveSearchCloseTargets — the page
 * applies the target to its setter. No state, no effects.
 */
export function resolveSaveSearchOpenTargets(): SaveSearchOpenTargets {
  return {
    showSaveSearchModal: true,
  };
}
