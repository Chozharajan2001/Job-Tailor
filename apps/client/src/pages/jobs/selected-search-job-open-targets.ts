export interface SelectedSearchJobOpenTargets {
  selectedSearchJob: unknown;
}

/**
 * JobsPage selected-search-job-open extraction. Pure helper: viewed job
 * in, selection targets out. Verbatim logic from the page's
 * handleViewSearchJob (the analytics-click guard stays at the call
 * site; selection passes the job straight through so the detail modal
 * opens). Mirrors resolveSelectedSearchJobCloseTargets — the close side
 * clears to null, this side carries the job. No state, no effects.
 */
export function resolveSelectedSearchJobOpenTargets(
  job: unknown,
): SelectedSearchJobOpenTargets {
  return {
    selectedSearchJob: job,
  };
}
