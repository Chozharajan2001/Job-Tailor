export type WatchType = "company" | "title";

export interface CreateWatchPayload {
  type: WatchType;
  value: string;
}

/**
 * JobsPage watch-wiring extraction. Pure helpers: state in, mutation
 * payload out. buildCreateWatchPayload is verbatim (type + value
 * straight through); parseWatchType hardens the page's unsafe
 * `as "company" | "title"` cast (unknown values fall back to
 * "company"). No state, no effects.
 */
export function buildCreateWatchPayload(
  type: WatchType,
  value: string,
): CreateWatchPayload {
  return { type, value };
}

export function parseWatchType(value: string): WatchType {
  return value === "title" ? "title" : "company";
}
