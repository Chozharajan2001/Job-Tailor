export interface SelectedJobLike {
  _id?: string;
}

export interface AttachResumeTargets {
  jobId: string;
  resumeId: string;
}

/**
 * JobsPage attach-resume-targets extraction. Pure helper: selected job
 * + resume id in, mutation params or null out. Verbatim guard from the
 * page's TrackerWorkspace onAttachResume (nothing to attach without a
 * selection; ids pass straight through to attachResumeMutation, which
 * builds the request via buildAttachResumeRequest). Mirrors
 * resolveApplicationModalOpenTargets / resolveQuickATSModalOpenTargets
 * — the page mutates only when non-null. No state, no effects.
 */
export function resolveAttachResumeTargets(
  selectedJob: SelectedJobLike | null | undefined,
  resumeId: string,
): AttachResumeTargets | null {
  const jobId = selectedJob?._id;
  if (!jobId) return null;
  return {
    jobId,
    resumeId,
  };
}
