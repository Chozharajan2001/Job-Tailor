export interface AddSourceOpenTargets {
  showAddSourceModal: boolean;
}

/**
 * JobsPage add-source-open extraction. Pure helper: no input, modal
 * open out. Verbatim logic from the QualityDashboard onRegisterSource
 * (show the modal). Mirrors resolveJobModalOpenTargets /
 * resolveSaveSearchOpenTargets — the page applies the target to its
 * setter. No state, no effects.
 */
export function resolveAddSourceOpenTargets(): AddSourceOpenTargets {
  return {
    showAddSourceModal: true,
  };
}
