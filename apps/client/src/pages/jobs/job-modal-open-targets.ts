export interface JobModalOpenTargets {
  showModal: boolean;
}

/**
 * JobsPage job-modal-open extraction. Pure helper: no input, modal
 * open out. Verbatim logic from the TrackerWorkspace onAddFirst (show
 * the modal). Mirrors resolveSaveSearchOpenTargets — the page applies
 * the target to its setter. No state, no effects.
 */
export function resolveJobModalOpenTargets(): JobModalOpenTargets {
  return {
    showModal: true,
  };
}
