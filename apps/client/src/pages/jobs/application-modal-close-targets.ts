export interface ApplicationModalCloseTargets {
  showApplicationModal: boolean;
}

/**
 * JobsPage application-modal-close extraction. Pure helper: no input,
 * modal close out. Verbatim logic shared by the createAppMutation
 * onSuccess and the JobsModals onCloseApplication (hide the modal).
 * Mirrors resolveJobModalCloseTargets / resolveAddSourceCloseTargets —
 * the page applies the target to its setter. No state, no effects.
 */
export function resolveApplicationModalCloseTargets(): ApplicationModalCloseTargets {
  return {
    showApplicationModal: false,
  };
}
