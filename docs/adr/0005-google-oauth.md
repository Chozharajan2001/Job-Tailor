# 0005 - Google OAuth for #15/#23: minimum scopes, testing-mode publishing

Status: Accepted 2026-12-30 - **Option B** accepted by the project owner
when approving the #23 build (testing-mode OAuth, minimum scopes split
by feature: `drive.file` for #23 now, Gmail scopes later under #15).
Built the same day on `feat/google-docs`; the owner live-test checklist
below remains the manual verification step and may still invoke
Option C if weekly reconnect proves unacceptable.

## Context

Two roadmap items need Google access and share one OAuth decision:

- **#23 Google Docs import/export** - pick a master Doc from the user's
  Drive, parse it via the existing resume-parse path; export the #17
  tailored DOCX as a new Google Doc copy (original never mutated).
- **#15 JobPilot Gmail** - create outreach drafts, send on approval,
  monitor and classify replies.

Today JobTailor has no Google integration at all (email is SMTP via
nodemailer; secrets follow the fail-fast pattern in
`apps/server/src/config/index.ts`). Both builds stand or fall on the
same foundations: minimum scopes, server-side refresh-token storage,
and revocation behaviour. This ADR records the spike evidence and the
recommended decision so the builds are execution, not archaeology.

## Evidence (2026-12-30, official Google docs)

### Scope classifications decide the cost

Google tiers scopes non-sensitive < sensitive < restricted. Restricted
scope data stored/transmitted on servers additionally requires a
third-party security assessment (CASA) before publishing to
production. Sources: Gmail scopes page and Drive scopes page
(developers.google.com/gmail/api/auth/scopes,
developers.google.com/drive/api/guides/api-specific-auth).

| Feature action                                  | Scope                            | Class          | Needed?                                                                            |
| ----------------------------------------------- | -------------------------------- | -------------- | ---------------------------------------------------------------------------------- |
| #23 pick a file to import                       | `drive.file` via Google Picker   | non-sensitive  | yes                                                                                |
| #23 read picked file content (Drive export/get) | `drive.file` (same grant)        | non-sensitive  | yes                                                                                |
| #23 create new Doc copy from tailored DOCX      | `drive.file` (app-created files) | non-sensitive  | yes                                                                                |
| #15 create Gmail drafts                         | `gmail.compose`                  | **restricted** | yes, if drafts are Gmail objects                                                   |
| #15 send approved mail                          | `gmail.send`                     | sensitive      | yes                                                                                |
| #15 read replies to classify them               | `gmail.readonly`                 | **restricted** | yes (metadata-only `gmail.metadata` is also restricted and cannot classify bodies) |

Key mechanics:

- **`drive.file` is per-file and Picker-driven**: it covers files the
  user opens with the app or shares via the Google Picker, plus files
  the app creates. A picked Doc is readable via Drive `files.export`
  under this scope alone - the Docs API scopes
  (`documents`/`documents.readonly`, both sensitive) are unnecessary
  for #23 and would only add verification burden.
- **The original Doc can never be mutated by export**: app-created
  copies are new files; `drive.file` gives no write grant to the
  picked original beyond what the user opened. The #23 invariant
  ("original user Doc never mutated") is enforced by the scope, not
  just by our code.
- **Gmail reply monitoring forces a restricted scope.** There is no
  non-sensitive or merely-sensitive way to read message bodies.
  Drafts (`gmail.compose`) are restricted too; `gmail.send` alone
  (send-after-approval in our own UI, no Gmail draft object) is only
  sensitive.

### Publishing status decides the token lifetime

- **Testing mode** (self-hosted fits here): up to 100 listed test
  users, unverified-app warning shown, and - the critical constraint -
  **refresh tokens expire 7 days after consent** for any app asking
  beyond basic profile scopes. Publishing to production stops the
  7-day expiry for new consents only (already-issued testing tokens
  keep their clock).
- **Production with non-sensitive scopes only** (`drive.file`):
  basic verification only.
- **Production with sensitive scopes** (`gmail.send`): OAuth app
  verification (justified scopes, demo, limited-use compliance).
- **Production with restricted scopes** (`gmail.compose`,
  `gmail.readonly`): verification **plus** CASA security assessment -
  an annual third-party audit cost that only makes sense if the app
  ever becomes multi-user/public, which is gated behind #24.

### Token lifecycle facts (both features)

- Offline access requires `access_type=offline`; a refresh token is
  issued on consent (use `prompt=consent` when (re)connecting).
- Access tokens are short-lived (~1h): mint per use from the stored
  refresh token, never persist access tokens.
- User revokes at Google (or password-change/session policies for
  Gmail scopes, or 6 months unused in production) -> refresh fails
  with `invalid_grant`. The app must treat this as "disconnected",
  not as a transient error, and prompt reconnect.
- Google caps refresh tokens per user per OAuth client (100, oldest
  invalidated) - one stored connection per user is unaffected.
- Incremental authorization (`include_granted_scopes=false`, request
  each feature's scopes at its own connect-time) lets #23 ship with
  `drive.file` alone and #15 add Gmail scopes later without
  re-reviewing the whole bundle.

## Options considered

- **A. Publish properly now** (production + verification + CASA for
  Gmail restricted scopes). Correct multi-user end-state, but pays
  verification/audit costs for a single-user self-hosted app - and
  CASA recurs annually. Revisit only if #24 un-gates SaaS.
- **B. Testing-mode OAuth, minimum scopes, split by feature**
  _(recommended)_. #23 ships on `drive.file` (non-sensitive, clean
  path). #15 requests `gmail.compose` + `gmail.send` +
  `gmail.readonly` in testing mode with the owner as the listed test
  user. Accepted costs: unverified-app warning (owner-only), and
  **weekly re-consent** when the 7-day testing refresh token expires
  - handled as a first-class "reconnect" state, never a silent
    failure. No verification/CASA spend until #24 argues for it.
- **C. No OAuth (fallback)**: #23 stays DOCX/PDF download (already
  shipped, #17); #15 composer emits copy-paste text / `.eml` drafts
  and replies are classified from manual import. Zero Google risk,
  loses the in-product magic. Preserved as the fallback if B's
  weekly-reconnect proves unacceptable in the live test below.

## Recommended decision (option B)

1. **One Google connection per user, incremental scopes.** Connect
   once for #23 (`drive.file`); #15 re-consents adding Gmail scopes.
   Record granted scopes from the token response.
2. **Server-side authorization-code flow.** `access_type=offline`,
   `prompt=consent` on connect/reconnect, `state` bound to the
   signed-in user (CSRF). Redirect URIs to register in Google Cloud:
   `http://localhost:5000/api/v1/google/callback` (dev) and
   `https://<render-domain>/api/v1/google/callback` (prod - added
   during #13 by the account owner).
3. **Encrypted refresh-token storage** (`GoogleConnection` model):
   `{ userId (unique), provider, encryptedRefreshToken,
scopes[], status: connected|disconnected, connectedAt,
lastRefreshAt }`. AES-256-GCM with a dedicated
   `GOOGLE_TOKEN_ENCRYPTION_KEY` env var (32-byte key; validated
   fail-fast when set, feature disabled with a clear 503 when unset -
   mirroring the `SOURCE_POLL_ADMIN_KEY` pattern in
   `config/index.ts`). Key never stored in the DB; tokens never
   returned to the client or logged; decryption only in the service
   layer. If a refresh response carries a rotated refresh token,
   re-encrypt and store it.
4. **Revocation is a state, not an error.** `invalid_grant` on
   refresh -> status `disconnected`, surface "Reconnect Google" in
   the UI, stop all sends/reads. Our own disconnect endpoint revokes
   at Google (`oauth2.googleapis.com/revoke`), then clears the stored
   token. No retry storms.
5. **Library: official `googleapis`** in the build branches (handles
   refresh/rotation/revocation semantics; hand-rolling invites
   subtle `invalid_grant` bugs). The spike adds no dependency.
6. **#15 draft shape**: Gmail drafts via `gmail.compose` in testing
   mode (B). If acceptance prefers avoiding restricted scopes
   entirely, drop Gmail draft objects - approval happens in our UI
   and sending uses only `gmail.send` (sensitive) - but reply reading
   still forces `gmail.readonly`. Record the choice at acceptance.

## Consequences

- #23 becomes a small build (Picker + Drive export/import + DOCX
  create) with a clean non-sensitive-scope story; it can ship before
  #15 and de-risk the shared connection/token plumbing.
- #15's Gmail build inherits the testing-mode constraints as product
  behaviour: connection health (days-to-expiry, disconnected state)
  becomes part of the outreach UX from day one.
- #13 gains owner steps when deploying: create the Google Cloud
  project, consent screen (External, Testing), add owner as test
  user, register both redirect URIs, set
  `GOOGLE_TOKEN_ENCRYPTION_KEY` + OAuth client id/secret in the
  Render dashboard (values never in git/chat/logs).
- Publishing to production (verification; CASA if Gmail restricted
  scopes remain) is explicitly deferred to the #24 SaaS gate -
  accepting B must not be read as permission to skip it later.
- If the live test shows weekly reconnect is a deal-breaker, option
  C remains available with no rework lost: the connection/token
  design simply goes unused.

## Live-test checklist (owner-run, ~20 min, when free)

1. Google Cloud console: create/select project -> OAuth consent
   screen (External, **Testing**) -> add your Google account as a
   test user -> create OAuth client (Web) with the two redirect URIs
   above.
2. In JobTailor (once a build branch exists): Connect Google ->
   consent -> confirm connection shows `drive.file` granted.
3. Pick a master Doc via the Picker; confirm import parses it and
   the original Doc is byte-unchanged afterwards.
4. Export a tailored DOCX; confirm a new Doc copy appears in Drive
   with our share link stored on the Resume version.
5. Revoke JobTailor access at myaccount.google.com/permissions;
   trigger any Google action; confirm the app flips to
   "disconnected" (no 500s, no silent retries) and reconnect
   restores access with a fresh consent.
6. (Testing-mode clock) Note the 7-day reconnect date the UI
   surfaces; decide from lived experience whether B stands or C is
   invoked.
