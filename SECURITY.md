# Security Policy

## Reporting a vulnerability

Do not open a public issue with exploit details. Use GitHub private
vulnerability reporting on this repository, or contact the maintainer
(Chozharajan M) privately via their GitHub profile.

## Supported versions

JobTailor is a pre-1.0 advanced MVP. Security fixes land on `master` only;
there are no supported release branches yet.

## Handling secrets

- `.env*` files are gitignored; only `.env.example` (placeholders) is tracked.
- `JWT_SECRET` / `JWT_REFRESH_SECRET`: >= 32 chars, distinct values.
- API keys (`jtk_...`) are SHA-256 hashed at rest, shown once, revocable;
  password change/reset revokes all of a user keys.
- Gitleaks scans history in CI and on push (`.husky/pre-push` tripwire).
- If a secret is ever committed, rotate it first, then purge history -
  assume anything committed is burned.

## Protections already in place (do not regress)

- bcryptjs password hashing; rotating refresh token in HttpOnly cookie;
  access token memory-only (never localStorage); login lockout + audit log.
- Zod validation on all inputs and LLM outputs; Helmet, CORS allowlist,
  rate limiting (auth stricter; admin router 10/min).
- Pino redaction of `x-api-key`, `x-admin-key`, passwords in request logs.
- SSRF guard (`url-guard.ts`, DNS pinning) for fetched URLs.
- Admin key: timing-safe digest compare, >= 32 chars enforced at boot.
- Registration gate: `REGISTRATION_MODE=open|allowlist|closed` - never
  leave a public deployment `open` (paid AI endpoints sit behind it).
- Extension: background worker is the sole API-key/network holder; page
  data rendered via `textContent` only.
