export interface UploadModalCloseTargets {
  showUploadModal: boolean;
}

/**
 * JobsPage upload-modal-close extraction. Pure helper: no input, modal
 * close out. Verbatim logic from the JobsModals onCloseUpload (hide the
 * modal). Mirrors resolveJobModalCloseTargets /
 * resolveApplicationModalCloseTargets — the page applies the target to
 * its setter. No state, no effects.
 */
export function resolveUploadModalCloseTargets(): UploadModalCloseTargets {
  return {
    showUploadModal: false,
  };
}
