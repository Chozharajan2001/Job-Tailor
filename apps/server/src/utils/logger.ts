import pino from "pino";
import { config } from "../config/index.js";

/**
 * Redaction paths for sensitive request material. pino-http's default request
 * serializer copies the whole header object onto every request/completion
 * line, so the extension bearer key (x-api-key) and the poller admin secret
 * (x-admin-key) would otherwise land in logs in plaintext — logs that reach
 * aggregators/dashboards with far weaker guarantees than the database.
 * Exported so the behavior is testable against a throwaway sink.
 */
/**
 * Leaf field names that must never reach logs at any nesting depth.
 * fast-redact's `*` matches exactly ONE path segment (verified against
 * pino 10), so each leaf needs its bare, `*.`, and `*.*.` forms to
 * cover the shapes pino-http / application logging actually produce:
 * `token`, `a.token`, `req.body.token` (AUD-23). The core token fields
 * also get the `*.*.*.` form (e.g. `err.response.data.token`).
 */
const SENSITIVE_LEAF_FIELDS = [
  "token",
  "accessToken",
  "refreshToken",
  "resetToken",
  "verificationToken",
  "password",
  "passwordHash",
  "currentPassword",
  "newPassword",
  "apiKey",
  "secret",
  "authorization",
] as const;

const DEEP_TOKEN_FIELDS = [
  "token",
  "accessToken",
  "refreshToken",
  "password",
] as const;

export const REDACT_PATHS: string[] = [
  "req.headers.authorization",
  "req.headers.cookie",
  "req.headers.set-cookie",
  "req.headers.x-api-key",
  "req.headers.x-admin-key",
  // Body token/password fields at every realistic depth (AUD-23):
  // req.body.* is the `*.*.` form; bare/`*.` cover flat log objects.
  ...SENSITIVE_LEAF_FIELDS.flatMap((field) => [
    field,
    `*.${field}`,
    `*.*.${field}`,
  ]),
  ...DEEP_TOKEN_FIELDS.map((field) => `*.*.*.${field}`),
];

/**
 * Structured application logger (pino).
 * - JSON output in production for log aggregation
 * - Pretty output in development
 * - Sensitive fields are redacted (see REDACT_PATHS)
 */
export const logger = pino({
  level:
    process.env.LOG_LEVEL ||
    (config.nodeEnv === "production" ? "info" : "debug"),
  ...(config.nodeEnv !== "production"
    ? { transport: { target: "pino-pretty", options: { colorize: true } } }
    : {}),
  redact: {
    paths: REDACT_PATHS,
    censor: "[REDACTED]",
  },
});
