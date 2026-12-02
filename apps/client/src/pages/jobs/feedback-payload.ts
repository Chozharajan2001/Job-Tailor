const KIND_TO_INTERACTION = {
  dead: "flag_expired",
  spam: "flag_spam",
  still_hiring: "still_hiring",
} as const;

export type FeedbackKind = keyof typeof KIND_TO_INTERACTION;

export type FeedbackInteraction = (typeof KIND_TO_INTERACTION)[FeedbackKind];

export interface FeedbackPayload {
  canonicalJobId: string;
  interactionType: FeedbackInteraction;
}

/**
 * JobsPage feedback-payload extraction. Pure helper: job id + report
 * kind in, /search/feedback body out. Centralizes the three scattered
 * literals (modal dead/spam reports plus the still-hiring mutation).
 * Generic over kind so callers keep the narrow interaction type their
 * mutation expects. No network, no state.
 */
export function buildFeedbackPayload<K extends FeedbackKind>(
  canonicalJobId: string,
  kind: K,
): {
  canonicalJobId: string;
  interactionType: (typeof KIND_TO_INTERACTION)[K];
} {
  return { canonicalJobId, interactionType: KIND_TO_INTERACTION[kind] };
}
