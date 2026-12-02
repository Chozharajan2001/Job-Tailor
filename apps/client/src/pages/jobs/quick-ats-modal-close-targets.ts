export interface QuickATSModalCloseTargets {
  showQuickATSModal: boolean;
}

/**
 * JobsPage Quick ATS modal-close extraction. Pure helper: no input,
 * modal close out. Verbatim logic from the JobsModals onCloseQuickATS
 * (hide the modal). Mirrors resolveUploadModalCloseTargets /
 * resolveJobModalCloseTargets — the page applies the target to its
 * setter. No state, no effects.
 */
export function resolveQuickATSModalCloseTargets(): QuickATSModalCloseTargets {
  return {
    showQuickATSModal: false,
  };
}
