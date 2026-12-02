export interface ApplicationFormData {
  resumeId?: string;
  status?: string;
}

export interface ApplicationPayload extends ApplicationFormData {
  jobId: string;
}

/**
 * JobsPage application-payload extraction. Pure helper: modal form
 * data + selected job id in, create-application body or null out.
 * Verbatim logic from the page's JobsModals onSubmitApplication
 * (null when no job is selected, otherwise form spread plus jobId).
 * No mutations, no state.
 */
export function buildApplicationPayload(
  data: ApplicationFormData,
  selectedJobId: string | null,
): ApplicationPayload | null {
  if (!selectedJobId) return null;
  return { ...data, jobId: selectedJobId };
}
