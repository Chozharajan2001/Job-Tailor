export interface SelectedSearchJobCloseTargets {
  selectedSearchJob: null;
}

/**
 * JobsPage selected-search-job-close extraction. Pure helper: no input,
 * job clear out. Verbatim logic shared by the submitFeedbackMutation
 * onSuccess, the SearchJobDetailModal onClose, and the onImport
 * handler (clear the selection). Mirrors
 * resolveUploadModalCloseTargets / resolveJobModalCloseTargets — the
 * page applies the target to its setter. No state, no effects.
 */
export function resolveSelectedSearchJobCloseTargets(): SelectedSearchJobCloseTargets {
  return {
    selectedSearchJob: null,
  };
}
