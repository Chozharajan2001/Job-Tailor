export interface SaveSearchCloseTargets {
  showSaveSearchModal: boolean;
}

/**
 * JobsPage save-search-close extraction. Pure helper: no input, modal
 * close out. Verbatim logic from the JobsModals onCloseSaveSearch
 * (hide the modal; the name is left alone — clearing it is owned by
 * resolveSaveSearchResetTargets on success). Mirrors
 * resolveUploadModalCloseTargets — the page applies the target to its
 * setter. No state, no effects.
 */
export function resolveSaveSearchCloseTargets(): SaveSearchCloseTargets {
  return {
    showSaveSearchModal: false,
  };
}
