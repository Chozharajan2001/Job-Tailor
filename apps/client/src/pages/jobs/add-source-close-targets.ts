export interface AddSourceCloseTargets {
  showAddSourceModal: boolean;
}

/**
 * JobsPage add-source-close extraction. Pure helper: no input, modal
 * close out. Verbatim logic shared by the createSourceMutation
 * onSuccess and the JobsModals onCloseAddSource (hide the modal).
 * Mirrors resolveSaveSearchResetTargets — the page applies the target
 * to its setter. No state, no effects.
 */
export function resolveAddSourceCloseTargets(): AddSourceCloseTargets {
  return {
    showAddSourceModal: false,
  };
}
