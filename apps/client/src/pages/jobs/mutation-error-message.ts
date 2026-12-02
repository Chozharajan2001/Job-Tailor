interface ServerErrorShape {
  response?: {
    data?: {
      error?: {
        message?: string;
      };
    };
  };
  message?: string;
}

/**
 * JobsPage mutation-error extraction. Pure helper: unknown error + page
 * fallback in, display message out. Verbatim precedence from the page's
 * five toast.error sites (server message, then client message, then the
 * caller-supplied fallback). No toasts, no mutations.
 */
export function getMutationErrorMessage(
  error: unknown,
  fallback: string,
): string {
  if (typeof error === "object" && error !== null) {
    const shaped = error as ServerErrorShape;
    const server = shaped.response?.data?.error?.message;
    if (server) return server;
    if (shaped.message) return shaped.message;
  }
  if (typeof error === "string" && error) return error;
  return fallback;
}
