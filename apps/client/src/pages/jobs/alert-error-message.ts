interface AlertErrorShape {
  response?: {
    data?: {
      error?: {
        message?: string;
      };
    };
  };
}

/**
 * JobsPage alert-error extraction. Pure helper: unknown error +
 * fallback in, display message out. Verbatim precedence from the
 * page's five alert(...) onError sites (server message, then the
 * caller-supplied fallback — deliberately no err.message, unlike the
 * toast-based getMutationErrorMessage). No alerts, no mutations.
 */
export function getAlertErrorMessage(error: unknown, fallback: string): string {
  if (typeof error === "object" && error !== null) {
    const message = (error as AlertErrorShape).response?.data?.error?.message;
    if (message) return message;
  }
  return fallback;
}
