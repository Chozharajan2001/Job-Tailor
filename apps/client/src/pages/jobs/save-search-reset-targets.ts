export interface SaveSearchResetTargets {
  showSaveSearchModal: boolean;
  saveSearchName: string;
}

/**
 * JobsPage save-search-reset extraction. Pure helper: no input, modal
 * close + name clear out. Verbatim logic from the page's
 * saveSearchMutation onSuccess (hide modal, blank the name). Mirrors
 * resolveTrackerClearTargets — the page applies the two targets to
 * its setters. No state, no effects.
 */
export function resolveSaveSearchResetTargets(): SaveSearchResetTargets {
  return {
    showSaveSearchModal: false,
    saveSearchName: "",
  };
}
