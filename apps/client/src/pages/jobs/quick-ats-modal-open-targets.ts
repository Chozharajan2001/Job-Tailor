export interface SelectedJobLike {
  _id?: string;
}

export interface QuickATSModalOpenTargets {
  showQuickATSModal: boolean;
  jobId: string;
}

/**
 * JobsPage Quick-ATS modal-open extraction. Pure helper: selected job
 * in, open targets or null out. Verbatim logic from the TrackerWorkspace
 * onQuickATSCheck (guard on missing selection, then show the modal and
 * carry the job id for the mutation). Mirrors
 * resolveApplicationModalOpenTargets — the page applies the targets to
 * its setter and mutation. No state, no effects.
 */
export function resolveQuickATSModalOpenTargets(
  selectedJob: SelectedJobLike | null | undefined,
): QuickATSModalOpenTargets | null {
  const jobId = selectedJob?._id;
  if (!jobId) return null;
  return {
    showQuickATSModal: true,
    jobId,
  };
}
