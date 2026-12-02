/**
 * JobsPage feedback endpoint extraction. Single shared constant for the
 * two /search/feedback call sites (still-hiring mutation and the
 * dead/spam submitFeedback mutation). The bodies differ per caller and
 * stay with buildFeedbackPayload / the inline params; only the endpoint
 * string is duplicated, so only it moves here. No network, no state.
 */
export const FEEDBACK_URL = "/search/feedback" as const;
