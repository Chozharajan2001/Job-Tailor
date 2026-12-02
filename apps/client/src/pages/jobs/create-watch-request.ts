import {
  buildCreateWatchPayload,
  type CreateWatchPayload,
  type WatchType,
} from "./watch-payload";

export interface CreateWatchRequest {
  url: string;
  body: CreateWatchPayload;
}

/**
 * JobsPage create-watch extraction. Pure helper: form state in, POST
 * request out. Endpoint is the watches collection; the body reuses
 * buildCreateWatchPayload verbatim (type + value straight through).
 * Mirrors buildWatchToggleRequest. No network, no state.
 */
export function buildCreateWatchRequest(
  type: WatchType,
  value: string,
): CreateWatchRequest {
  return {
    url: "/search/watches",
    body: buildCreateWatchPayload(type, value),
  };
}
