export interface JobModalCloseTargets {
  showModal: boolean;
}

/**
 * JobsPage job-modal-close extraction. Pure helper: no input, modal
 * close out. Verbatim logic shared by the createJobMutation onSuccess
 * and the JobsModals onCloseJDPaste (hide the modal). Mirrors
 * resolveAddSourceCloseTargets — the page applies the target to its
 * setter. No state, no effects.
 */
export function resolveJobModalCloseTargets(): JobModalCloseTargets {
  return {
    showModal: false,
  };
}
