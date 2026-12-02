import { getMutationErrorMessage } from "./mutation-error-message";

export interface IngestedJobLike {
  jobTitle: string;
  companyName: string;
}

/**
 * JobsPage ingest-message extraction. Pure helpers: mutation payloads
 * in, alert text out. Success is verbatim (title + company template);
 * error reuses getMutationErrorMessage with an ingest prefix and a safe
 * "Unknown error" fallback. No alerts, no mutations.
 */
export function buildIngestSuccessMessage(job: IngestedJobLike): string {
  return `Job successfully crawled & indexed: "${job.jobTitle}" at ${job.companyName}`;
}

export function buildIngestErrorMessage(err: unknown): string {
  return `Ingestion failed: ${getMutationErrorMessage(err, "Unknown error")}`;
}
