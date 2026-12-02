export interface IngestResetTargets {
  ingestUrlInput: string;
}

/**
 * JobsPage ingest-reset extraction. Pure helper: no input, cleared
 * ingest input out. Verbatim logic from the page's ingestUrlMutation
 * onSuccess (blank the URL field). Mirrors resolveSaveSearchResetTargets
 * and resolveTrackerClearTargets — the page applies the target to its
 * setter. No state, no effects.
 */
export function resolveIngestResetTargets(): IngestResetTargets {
  return {
    ingestUrlInput: "",
  };
}
