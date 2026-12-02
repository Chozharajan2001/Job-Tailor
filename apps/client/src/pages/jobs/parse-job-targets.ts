export interface SelectedJobLike {
  _id?: string;
}

export interface ParseJobTargets {
  jobId: string;
}

/**
 * JobsPage parse-job-targets extraction. Pure helper: selected job in,
 * mutation params or null out. Verbatim guard from the page's
 * TrackerWorkspace onParse (nothing to parse without a selection; the
 * id passes straight through to parseJDMutation, which builds the
 * request via buildParseJDUrl). Mirrors resolveAttachResumeTargets —
 * the page mutates only when non-null. No state, no effects.
 */
export function resolveParseJobTargets(
  selectedJob: SelectedJobLike | null | undefined,
): ParseJobTargets | null {
  const jobId = selectedJob?._id;
  if (!jobId) return null;
  return {
    jobId,
  };
}
