export interface SelectedJobLike {
  _id?: string;
}

export interface ApplicationModalOpenTargets {
  selectedJobId: string;
  showApplicationModal: boolean;
}

/**
 * JobsPage application-modal-open extraction. Pure helper: selected job
 * in, open targets or null out. Verbatim logic from the TrackerWorkspace
 * onCreateApplication (guard on missing selection, then select the id
 * and show the modal). Mirrors resolveApplicationModalCloseTargets —
 * the page applies the targets to its setters. No state, no effects.
 */
export function resolveApplicationModalOpenTargets(
  selectedJob: SelectedJobLike | null | undefined,
): ApplicationModalOpenTargets | null {
  const selectedJobId = selectedJob?._id;
  if (!selectedJobId) return null;
  return {
    selectedJobId,
    showApplicationModal: true,
  };
}
