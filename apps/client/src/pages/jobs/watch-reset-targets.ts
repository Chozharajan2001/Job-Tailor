export interface WatchResetTargets {
  newWatchValue: string;
}

/**
 * JobsPage watch-reset extraction. Pure helper: no input, cleared
 * watch input out. Verbatim logic from the page's createWatchMutation
 * onSuccess (blank the value field). Mirrors resolveIngestResetTargets
 * and resolveSaveSearchResetTargets — the page applies the target to
 * its setter. No state, no effects.
 */
export function resolveWatchResetTargets(): WatchResetTargets {
  return {
    newWatchValue: "",
  };
}
