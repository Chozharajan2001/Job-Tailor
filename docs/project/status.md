# JobTailor MVP Status

> Last updated: 2026-12-30 (test baseline re-measured - see Verified; feature record below as of 2026-10-05. Tier 1.5 remediation: H1–H5 fixed and test-pinned, H6 cross-tab refresh lock + H7 registration gate + H8 SSRF pinned lookup shipped 2026-09-30, H9 retracted as a false finding; M2 static 5xx bodies and M3 admin-key hardening shipped 2026-10-05, M4 closed as won't-fix; Tier 1 complete — discovery shipped, #16 ghost-listing detection shipped, extension code-complete with 2 open sub-items, ATS engine v2 done)
> Prioritized next-work roadmap lives in [docs/project/roadmap.md](./roadmap.md). This file records what is built.

## Tier 1 Feature 2 Code-Complete (2 Open Sub-Items): Chrome Extension Auto-Track

A Manifest V3 browser extension (`apps/extension/`) detects when the user submits a job application on Greenhouse, Lever, Ashby, or Workday and — after an explicit popup confirm — creates the Job + Application on the server in one idempotent call.

- **Server side:** per-user API keys (`jtk_…`, SHA-256 hashed at rest, shown once, revocable — `ApiKey` model, `/api/v1/apikeys` JWT-protected CRUD, `authenticateByApiKey` middleware); `POST /api/v1/applications/from-extension` upserts the Job (exact `jobLink` → company+title within 60 days → create) and creates an Application with status `applied` and a provenance timeline event. Re-firing the same draft never duplicates (relies on the `(userId, jobId)` unique index).
- **Extension side:** platform registry with URL matchers (lookalike-domain-safe), per-platform detectors (thank-you URL / confirmation copy) and extractors (og:title, posting selectors, Ashby's `__ASBY__DATA` read as text without executing page JS); content script with MutationObserver + SPA history hooks; badge + confirm popup rendering page data via `textContent` only; options page with API-key storage, per-platform enable/always-add toggles, and a connection probe that distinguishes bad key (401) from valid key (400).
- **Security posture:** only the background service worker holds the key and touches the network; content scripts never see it. "Always add" is opt-in per platform, off by default.
- **Tests:** 26 extension tests (manifest, registry, fixture-based detector/extractor logic incl. a script-injection resistance case) + server tests (apikey 12, upsert 5, from-extension 6, e2e flow 1). Build verified producing a loadable `dist/`.
- **Manual step remaining:** load `apps/extension/dist` via chrome://extensions → Load unpacked and apply to a live Greenhouse/Lever/Ashby/Workday posting (real-DOM verification; fixtures pin our assumptions, not theirs). LinkedIn + SmartRecruiters are deliberate v1 non-goals.
- **Open sub-item (client UI):** no "Settings → API keys" page exists in the client yet. **Supported path until it ships:** issue/list/revoke keys with curl (or any HTTP client) against the JWT-protected `/api/v1/apikeys` endpoints; `POST /api/v1/apikeys` returns the raw `jtk_…` key exactly once.

## Tier 1 Feature 1 Shipped: Live Job Discovery

The `CanonicalJob` search index can now be populated from public career-page APIs on a schedule — the first-run empty-index gap flagged by the competitor audit is closed at the backend layer. Details:

- **4 connectors** — Greenhouse (`boards-api.greenhouse.io`), Lever (`api.lever.co`), Ashby (`api.ashbyhq.com`), RemoteOK (firehose). Registered under `apps/server/src/services/source-connectors/`.
- **Source poller** — `pollSource` fetches one registry row, ingests each job via the widened `IngestionService.ingestJob` (`api_connector` sourceType, `extractionConfidence 0.9`, no LLM at poll time), then updates `lastPolledAt`, `errorCount`, and trust score. `pollDueSources` runs the batch with concurrency cap 5 and circuit-breaks a source after 5 consecutive failures. `runWithConcurrency` pool is local, no new npm dependency.
- **Admin surface** — `POST /api/v1/admin/seed-sources` and `POST /api/v1/admin/poll-due-sources`, both behind an `x-admin-key` shared secret (`SOURCE_POLL_ADMIN_KEY` env var). Zod validates `companyId` shape to prevent malformed tokens. Since 2026-10-05 the key is compared as a SHA-256 digest through `timingSafeEqual`, a set-but-short (< 32 char) key is refused at boot, and the router carries a 10/minute limit (`429 ADMIN_RATE_LIMITED`).
- **Bootstrap data + CLI** — `data/seed-companies.json` (~23 known Greenhouse / Lever / Ashby tokens plus the RemoteOK firehose row) and `scripts/seed-sources.mjs`.
- **Scheduled runner** — `.github/workflows/poll-sources.yml` triggers `poll-due-sources` every 6 hours once the backend is deployed.
- **Race fix uncovered by the e2e test** — `IngestionService.ensureDefaultSources` now uses an atomic upsert instead of `findOne → create`, so concurrent pollers don't hit the unique-name index.
- **New tests**: 12 connector tests, 5 ingestion-connector tests, 10 source-poller tests, 4 seed tests, 7 admin-route tests, 2 e2e tests. Suite grew from 77 → 117 server tests.

What the poller intentionally does **not** do: parse the JD with the LLM. Cost is bounded to user view-time — the client's existing "Parse JD with AI" flow on the Jobs page handles that when the user actually engages with a canonical job.

## Security Audit (2026-09-27) — H1–H5 Fixed

Four parallel read-only domain audits (server security, data layer, client, extension/CI) produced 8 high, ~12 medium, ~10 low findings — zero critical. Fixed and test-pinned the same day:

- **H1** Request logs redacted `x-api-key`/`x-admin-key` (pino-http default serializers leaked both in plaintext); pinned by a sink-level redaction test.
- **H2** Password change/reset now revoke all live API keys; deactivated accounts are refused even with a valid key (audit-logged).
- **H3** Greenhouse connector fetches per-job content (the list endpoint omits it — the platform had been ingesting zero jobs while reporting healthy); a poll that fetches N but ingests 0 now counts as a source failure.
- **H4** `Job.savedAt` added to the schema (interface-only before → default sort was non-deterministic).
- **H5** `DELETE /jobs/:id` cascades to Applications and job-specific Resumes (dangling rows held the (userId,jobId) unique index).

Open items (ranked in docs/project/roadmap.md Tier 1.5): H6 cross-tab refresh race, H7 registration gate before any deploy, H8 SSRF DNS-rebinding pinning, plus mediums M1–M12 (trust proxy, error echoes, admin-key hardening, Cloudinary private PDFs, feed bounds, verify-email retry loop, connector timeouts, dedup revival, remaining races, gitleaks wiring, extension storage/https, detector false-positives) and ~10 lows; `npm audit fix` pending (3 advisories).

## Summary

JobTailor is an advanced MVP. The resume tailoring loop, job search engine, profile management, session handling, and the full application tracker workflow are operational end-to-end.

Verified:

```bash
npm run typecheck  ✅ (4/4 tasks: shared-types, server, client, extension)
npm run lint       ✅ (3/3 tasks, 0 errors)
npm run test       ✅ (332 tests: 276 server across 42 files (40 under
                          src/tests/, 2 under src/services/ai-provider/__tests__/), 26 extension
                          (3 files), 30 client (8 files) — auth smoke, silent-refresh lock, drawer shell, delete confirm + page gates + shared Modal)
npm run test:coverage --workspace=job-tailor-server
                   ✅ (measured surface incl. controllers+routes: 62.2 stmts /
                       71.5 branch / 65.9 funcs / 62.2 lines; floors 55/50/59/55)
```

**Re-measured 2026-12-30:** `npm test` (turbo `--force --concurrency=1`): **567 passed** - client 255 tests/106 files, server 277 tests/42 files, extension 35 tests/4 files. First server run: `auth.test.ts` and `job.test.ts` hit 60s suite-hook timeouts while mongodb-memory-server downloaded its binary (781MB) - 260 passed, 17 skipped, 0 assertion failures; rerun of both suites passed 17/17, hence server 277. The 332-test block above is the 2026-10-05 snapshot kept for history; coverage figures likewise not re-measured (floors 55/50/59/55, last measured above them 2026-10-05). `npm audit` the same day measured 41 vulnerabilities (8 critical / 17 high / 16 moderate); the non-breaking fix on `fix/npm-audit` reduced it to 14 (5 critical / 3 high / 6 moderate) - every residual needs a breaking major (mongoose 9, nodemailer 11, vitest 5, happy-dom 21, jsdom 31), deferred to separate upgrade branches rather than forced. Post-#4/#5/#7/fix full-suite re-run (2026-12-30, `fix/npm-audit` branch): **610 passed** - server 308/48 files, client 267/110, extension 35/4 (supersedes the 567 count above, measured before those additions). Post-#8 full-suite re-run (2026-12-30, `feat/tailoring-depth`): **632 passed** - server 327/51 files, client 270/111, extension 35/4. Post-#9 full-suite re-run (2026-12-30, `feat/ats-parsability`): **647 passed** - server 338/53 files, client 274/112, extension 35/4. Post-#10 full-suite re-run (2026-12-30, `feat/analytics-depth`): **655 passed** - server 341/54 files, client 279/113, extension 35/4. Post-#11 full-suite re-run (2026-12-30, `feat/testing-gaps`): **677 passed** - server 363/56 files, client 279/113, extension 35/4; Playwright E2E reported separately (1 passed locally via system Chrome). Post-#12 full-suite re-run (2026-12-30, `feat/ui-polish`): **680 passed** - server 363/56 files, client 282/114, extension 35/4; Playwright E2E (extended with keyboard-drag) 1 passed locally via system Chrome. Post-extension-hardening full-suite re-run (2026-12-30, `feat/extension-hardening`): **696 passed** - server 363/56 files, client 282/114, extension 51/6. Post-residual-cleanup full-suite re-run (2026-12-30, `fix/residual-cleanup`): **706 passed** - server 373/58 files, client 282/114, extension 51/6. Post-#18 full-suite re-run (2026-12-30, `feat/tailoring-review`): **720 passed** - server 377/59 files, client 292/116, extension 51/6; Playwright E2E (extended with review dismiss+save) 1 passed locally via system Chrome. Post-#17 full-suite re-run (2026-12-30, `feat/docx-tailoring`): **727 passed** - server 384/61 files, client 292/116, extension 51/6 (DOCX fidelity spike suite included; first suite attempt hit a transient client-worker OOM with no stray processes, clean rerun green). Post-#21 full-suite re-run (2026-12-30, `feat/feed-scale`): **734 passed** - server 391/64 files, client 292/116, extension 51/6. Post-#22 full-suite re-run (2026-12-30, `feat/gamification`): **751 passed** - server 404/65 files, client 296/117, extension 51/6. Post-#23 full-suite re-run (2026-12-30, `feat/google-docs`): **786 passed** - server 434/69 files, client 301/118, extension 51/6.

All suites are hermetic (in-memory MongoDB, AI providers stubbed at the boundary) — identical results with or without real keys in `apps/server/.env`. Not yet verified: production deployment (local pre-flight builds + production boot smoke passed 2026-12-30; platform verification is the guided #13 runbook in docs/deployment.md, pending account-owner dashboard steps), and the extension's real-DOM pass (open manual step above).

## Completed

- Monorepo with client, server, shared types, and deploy configs.
- **Robust Session & JWT Auth**: Register, login, logout, current-user endpoints, automated silent token refresh (HttpOnly cookie), and a global re-login popup overlay protecting unsaved user modifications.
- MongoDB models for users, profiles, jobs, resumes, and applications.
- **Master Profile CRUD**: Full CRUD support for skills, experience, projects, education, and certifications.
- Manual JD entry and OpenAI JD parsing.
- Tailored resume generation from profile and parsed JD.
- ATS score breakdown with matched, missing, weak skills, and action items.
- Dashboard, profile, jobs, resume tailor, tracker, analytics, and interview mode pages.
- Rate limiting, validation, error handling, CORS, Helmet.
- TypeScript and production build passing.
- **Advanced Job Search Engine (Sprints 1–4 Complete)**:
  - Unified URL ingestion crawler and copy-paste pipeline.
  - Multi-level deduplication (L1 exact URL, L2 company/title, L3 text hash similarity).
  - In-memory deterministic relevance ranking (exact title, company, trust, freshness boosting).
  - Personalized profile skills match boosts and synonym expansion.
  - Saved-search queries and notification alert dispatcher.
  - Dynamic user-facing alerts inbox and saved alerts management settings.
  - Stale job database cleanup deactivation scheduler.
  - Personalized discover feed (skills + watches) with tracker exclusions.
  - Custom Keyword Watches (companies and titles) triggering automatic alerts.
  - Batch "read all" alert lifecycle controls.
  - Verification state tracking (`unverified | verified | failed | suspicious`) on canonical jobs.
  - Async URL health pings with source trust decay.
  - `SearchQueryLog` and `JobInteractionLog` analytics storage in MongoDB.
  - Failed and suspicious jobs excluded from search index and curated feeds.
  - Quality Dashboard UI: source trust audit, verification breakdown, query metrics, manual check trigger.
- **MVP Workflow (Sprint 5 Complete)**:
  - Application creation flow: `POST /applications`, `CreateApplicationModal`, and Kanban board wired.
  - PDF export: `generatePDF` service, `POST /resumes/:id/pdf` endpoint, download buttons on tailor page and tracker.
- **Resume Template Library (#4, 2026-12-30)**: 5 Puppeteer templates (classic/modern/minimal/professional/compact) in `resume-templates.ts` over one identical section structure; picker on the tailor page stored per resume version (`templateId` in shared-types + model + Zod on generate/create/update), per-card switcher via the existing update endpoint; classic preserves the pre-#4 rendering and is the default for legacy resumes.
- **Cover Letter Generator (#5, 2026-12-30)**: `POST /applications/:id/cover-letter` generates a truth-bounded letter from profile + parsed JD (structured AI output, Zod-validated, deterministic profile-only fallback on provider failure), stored on Application (`coverLetter`), editable inline in the Tracker Cover Letter tab, PDF export via the #4 template engine using the linked resume's template.
- **UI Onboarding Fixes (#7, 2026-12-30)**: dashboard guided 3-step empty state for new users (profile -> job/JD -> tailor, driven by `isDashboardEmpty` on analytics totals, `OnboardingStepsCard` component), CreateApplicationModal resume picker grouped by type (this-job / profile-master / other, tested `resumeGroups` util); the profile completeness widget pre-existed and was verified, not rebuilt.
- **Email Digest (#6, 2026-12-30)**: per-user `emailDigest` preferences + `digestHistory` (cap 200) on User; `runEmailDigest` reuses `FeedService` ranking with ghost-risk hard-skip (unless verdict `real`) and sent-history dedup, sends via SMTP (`sendEmailDigestHtml`, skips cleanly when unconfigured), node-cron scheduler daily/Monday 09:00 registered in `app.ts`; Settings UI + HMAC-signed unsubscribe link (30-day token). `PUBLIC_API_URL` env added for absolute unsubscribe links in split-origin deploys.
  - Outcome recording: `PATCH /applications/:id/outcome` with `callbackReceived`, `rejectedReason`, `offerAmount` and timeline events.
  - Reminder completion: `PATCH /applications/:id/reminders/:rid/complete` marks done with timeline event.
  - Tracker Outcomes tab: callback toggle, rejection reason, offer details, and reminders list with Mark Complete.
- **Tailoring Depth (#8, 2026-12-30)**: deterministic JD-relevance ranking in `tailor-ranking.ts` (no LLM calls) - skills graded exact/synonym/token-subset vs required/preferred JD terms with category affinity, seniority fit, proficiency and highlight bonuses; bullets ranked by required/preferred term hits, weighted focus-tag credit (secondary tags earn partial credit) and JD token overlap, then capped per role. Replaces highlight-only skill ordering and the primary-tag-only bullet sort (which mutated the profile array in place); ranking never mutates its inputs. Golden tests in `tailor-ranking.test.ts` (7 tests).
- **Real ATS Emulation / Parsability (#9, 2026-12-30)**: `POST /resumes/:id/parsability-check` generates the export PDF in-memory (new `generateResumePdfBuffer` in pdf-generator, no Cloudinary side effect), parses it back with pdf-parse, and verifies rendered headings, every skill, role/company and project survived (`parsability.service.ts` pure verifier; result stored on `atsScore.parsability`, overall score untouched); ParsabilityBadge with re-check button on the tailor resume card. First manual end-to-end (system Chrome, all 5 templates) exposed a real defect: h2 letter-spacing above 1pt extracted as spaced glyphs ("S K I L L S") in 4/5 templates - reduced to 0.5-1pt, all 5 now verified parsable. Hermetic route test mocks only Puppeteer rendering and parses a hand-built PDF for real.
- **Analytics Depth (#10, 2026-12-30)**: `GET /analytics/time-series` (12 zero-filled UTC-Monday buckets: applications, interviews, interviewRate, avgAtsScore via linked resumes) and `GET /analytics/score-cohorts` (all-time 0-49/50-74/75+/no-score bands vs interview/offer rates) in analytics.controller; WeeklyTrendPanel + ScoreCohortsPanel on AnalyticsPage with benchmark tooltips, small-sample (<10) warnings, and an explicit current-status caveat (trends are retrospective - no status-change ledger exists). KPI tooltips were verified as already shipped (AWKWARD #6) and pinned by test rather than rebuilt. Hand-rolled bars, no chart dependency.
- **Testing Gaps (#11, 2026-12-30)**: audit-first close-out - most modes were already pinned (connector deadline abort, SSRF pinning, connector HTTP-throw, adapter happy paths, manager fallback). Added `fetch-edge-cases.test.ts` (14: non-JSON bodies, wrong-shape payloads, greenhouse detail-403, fetchJobDetail, safeFetchText redirect-loop/403/empty/SPA-shell/timeout - no production fixes needed, all modes already fail sanely) and `provider-adapter-errors.test.ts` (8: Nvidia structured, SDK-rejection pass-through, malformed-JSON rejection). Added Playwright E2E (apps/client/e2e + playwright.config.ts): harness boots memory-Mongo + real API (NODE_ENV=development required - app.ts binds no port under test) + Vite, seeds verified user/parsed job/profile (parsedJD planted via driver - parseJD needs live AI), smoke covers login -> jobs -> tailor (AI-off degraded) -> create application -> move to Interview; green locally via system Chrome (1 passed, ~21s incl. boot). E2E is a separate test:e2e script + CI job (SHA-pinned actions, bundled-Chromium install; first CI run unverified yet) and is NOT part of the unit-suite count or merge gate.
- **UI Polish (#12, 2026-12-30)**: Kanban keyboard drag-and-drop - `KeyboardSensor` wired into TrackerPage's `DndContext` with a local coordinate getter (`components/tracker/keyboard-coordinates.ts`: arrows +/-25px, Home/End extremes; unit-tested) instead of adding `@dnd-kit/accessibility`, and no `@dnd-kit/sortable` (cross-column status moves do not need it; StatusMenu remains an equivalent operable path). Key wiring fix found via E2E: the card handle must carry `ref={setActivatorNodeRef}` or the sensor never engages. Verified in the Playwright smoke (Space pickup -> aria-pressed, ArrowRight x15 -> drop lands in Applied, then menu path to Interview). Quick ATS preview button added to ResumeTailorPage reusing the JobsPage endpoint/modal (`QuickATSCheckModal`, `buildQuickATSRequest`). JobsPage split remainder and filter/search bar closed by measurement/audit: JobsPage is 873 lines composing extracted workspaces (TrackerWorkspace/TrackerFilterBar/GlobalSearchWorkspace/JobDetailPanel/JobsModals), and filter+search+sort already existed pinned by job-filters.test.ts - no churn extraction performed.
- **Extension Hardening (pre-#14, 2026-12-30)**: detectors' body-copy path is now heading-scoped (`hasHeadingMatching` in utils/text.ts - confirmation copy must be in an h1-h3/role=heading; URL/title signals unchanged; Lever's pre-submit form no longer counts as a marker), closing the false-positive hole where posting pages with FAQ copy + universal chrome (main/h1/form/section) fired the detector. Pending drafts are now a per-tab record (`utils/pending-drafts.ts`): simultaneous applications no longer overwrite one slot, badge shows the real count (9+ cap), confirm/dismiss removes only that tab's entry, closed-tab drafts prune via tabs.query ids (no new manifest permission), and the legacy single `pendingDraft` migrates once. Popup resolves the active tab's draft (most-recent fallback). Verified by fixtures/unit tests (extension 35 -> 51 tests) + typecheck/lint/build; the live real-DOM verification gate for #14 remains open and user-owned.
- **Residual Cleanup Batch (2026-12-30, `fix/residual-cleanup`)**: Tier 1.5 L-batch remainders closed - ingestion salaryRange threading (Lever numeric range mapped RawJob -> CanonicalJobInput -> poller -> CanonicalJob; Ashby compensation is text-only and deliberately unmapped rather than parsed into invented numbers); feedback trust dedup (one flag/still_hiring per user/job/type - repeats no longer re-decay source trust) + per-IP rate limits on feedback/click routes (owner-authenticated semantics kept - client feedback flows cannot hold an admin key; decision recorded in code); dedupe URL boundary fix (fragment/query/trailing-slash normalization, `/jobs/1` no longer prefix-matches `/jobs/12`); shared-types `jobId`/`resumeId` nullability aligned to server; queryKeys drift cleanup (dead `applications.all` helper aligned to the real `['applications']` key + `detail` helper, ProfilePage/TrackerPage/CreateApplicationModal/CoverLetterSection/InterviewModePage converted). Remaining by design: npm breaking-major upgrades (14 residuals), full console/any sweeps.
- **Tailoring Review UX (#18, 2026-12-30)**: per-line diff of master profile vs tailored resume (summary reworded, skills/bullets moved, bullets/projects removed-by-tailor) with accept/dismiss toggles resolving into a working copy (`pages/tailor/review.ts` pure diff/resolver - dismiss-all reproduces master exactly, pinned by tests); deterministic truth-bounded one-click fixes (synonym/evidence emphasis moves only - no-evidence skills get no fabricated fix); `POST /resumes/projected-score` dry-run (scoreATS only, no persistence, no cache pollution, rate-limited) with golden projected==rescore test; panel on ResumeTailorPage saves via the existing PUT contract. Verified by unit/component/endpoint tests + Playwright smoke extended with a dismiss+save step (1 passed). LLM wording-rewrite fixes and DOCX review (#17) remain follow-ups.
- **DOCX-Preserving Tailoring (#17, 2026-12-30)**: spike-gated build (ADR 0003) - pizzip + fast-xml-parser preserveOrder rewrite only mapped w:t text in word/document.xml (other parts byte-identical; run-split paragraphs joined/redistributed into existing runs; tables included; headers/footers v1-excluded; hyperlink text relocates to first run - documented). `POST /resumes/upload-docx` stores the immutable master (Cloudinary raw, mirroring PDF upload) and populates the profile via the shared parser/upsert path; `POST /resumes/:id/docx` renders at download time from master + current sections (so #18 decisions apply) into a new job-linked version (Cloudinary or data-URL fallback). Deterministic replacements only in v1 - AI wording edits deferred behind the inventory interface. Verified by fidelity/unit/endpoint tests (master hash unchanged, unmatched structured bullets skipped, tailor-dropped bullet paragraphs blanked).
- **Feed Scale-Up (#21, 2026-12-30)**: seed registry 23 -> **200 live-verified sources** (Greenhouse 102, Ashby 79, Lever 18, RemoteOK 1) built by a committed validation sweep (`scripts/validate-seed.ts` + `seed-validation.service.ts`): three runs, 177 newly verified, dead tokens excluded with reasons (mostly wrong-platform 404s), idempotent re-runs. Poll capacity: list sweep 728 requests in 66.5s at concurrency 5 (p95 1.2s); full cycles at 200 sources outlast HTTP timeouts, so `POST /admin/poll-due-sources` is now async (202 + single-flight guard + `GET /admin/poll-status`) keeping the GH Action contract. Dashboard stats reworked to two grouped aggregations carrying lastPolledAt/errorCount/isEnabled (was 2N queries), surfaced in QualityDashboard. India boards spiked and rejected with evidence (ADR 0004: Internshala robots blanket-disallow, Naukri no public API, Indeed publisher API closed) - no connectors built. Production poll evidence remains gated on #13.
- **Gamification (#22, 2026-12-30)**: retention layer over tracker/outcomes - append-only `PointsLedger` (unique `eventKey` per verified event: job-linked resume tailored 10pts, application reaching applied 20, interview 30, offer 50; per-type daily caps 5/5/3/2 + 200 total daily cap, all server-side via `awardEventSafe` hooks in resume generation/application create+status/extension create so a points failure never breaks the main request); `GamificationProfile` holds opt-out + user-settable daily goals (0-5, defaults 1+1); 8 tiered badge rules evaluated on award into `EarnedBadge` (once per user+badge+season); UTC-quarter seasons with a daily 00:05 idempotent rollover job archiving to `SeasonArchive` (ledger untouched, counters derived per-season); `GET /gamification/me` + `PUT /gamification/settings` (Zod + service range validation); dashboard `GamificationPanel` (season/lifetime points, streak from ledger days, today goal bars, next-badge progress, earned chips - hidden entirely on opt-out, one-click turn-off) and Settings `GamificationPreferences`. No leaderboard, no client counters, no retroactive backfill. Verified by `gamification.test.ts` (13: dup-award-once, both caps, opt-out, goal validation, badge-once, streak, rollover idempotency, isolation, controller hooks) + panel component tests (4).
- **Google OAuth Spike (#15/#23, 2026-12-30)**: docs-only spike, ADR 0005 (Proposed, pending owner acceptance) - `drive.file` (non-sensitive, Picker per-file grants) covers #23 Docs import/export with no Docs API scopes and a scope-enforced never-mutate-original guarantee; #15 Gmail forces restricted `gmail.compose`/`gmail.readonly` (+ sensitive `gmail.send`), whose production path means verification + annual CASA - recommended instead: testing-mode publishing (<=100 test users, 7-day refresh-token expiry handled as a designed reconnect state) until the #24 SaaS gate, with encrypted (AES-256-GCM, env key) refresh-token storage, incremental scopes, `invalid_grant` -> disconnected handling, and official `googleapis` in the build branches. Fallback option C (no OAuth: DOCX download + copy-paste outreach) recorded. No code/dependency changes; owner live-test checklist (Cloud project, test user, revoke-and-observe) is in the ADR.
- **Google Docs Import/Export (#23, 2026-12-30)**: ADR 0005 Option B accepted by the owner on the build go-ahead - server-side OAuth (authorization-code flow, signed user-bound `state`, `drive.file` scope only) with per-user `GoogleConnection` holding the refresh token AES-256-GCM encrypted under `GOOGLE_TOKEN_ENCRYPTION_KEY` (fail-fast when malformed, feature 503 when unset, mirroring `SOURCE_POLL_ADMIN_KEY`); access tokens minted per use, rotations re-stored, `invalid_grant` flips the connection to a `disconnected` reconnect state (testing-mode 7-day expiry handled as designed UX, no retry storms), disconnect revokes at Google then clears the token; `googleapis` added (installed with `--legacy-peer-deps` for the pre-existing openai/zod4 peer conflict - lockfile diff limited to googleapis). Import: Picker-granted Doc exported via Drive as DOCX -> existing #17 text extraction -> `parseResumeText`/`upsertProfileFromParsed`, and the exported DOCX stored as the DOCX master (Cloudinary or data-URL fallback) so imported Docs feed design-preserving tailoring; the source Doc is only ever read (no update/write path to a picked file exists in `google-drive.service.ts`). Export: `POST /google/export/:id` renders the tailored DOCX bytes via the shared `renderTailoredDocxBuffer` (extracted from `resume-docx.controller`, behaviour unchanged - existing #17 tests green), creates a NEW Google Doc via Drive conversion, and stores `googleDocId`/`googleDocUrl`/`googleExportedAt` on the Resume version server-side. `GET /google/connect` returns the consent URL as JSON (a bare redirect cannot carry the Bearer token; no token-in-query-string). Client: Settings `GooglePreferences` (connect/reconnect/disconnect + callback outcome toast), Master Profile `GoogleImportButton` (lazy Picker load, needs `VITE_GOOGLE_PICKER_API_KEY`), Resume Tailor "Export to Google Docs" + stored Doc link on version cards. No Gmail scopes (incremental under #15, which inherits this plumbing), no Docs API scopes, no publishing/CASA. Verified by 35 new tests (server crypto/connection/drive/controller 30 + client panel 5) with Google mocked at the service/`googleapis` boundary - the owner live connection test (Cloud project, test user, revoke-and-observe 20-min checklist in ADR 0005) remains the manual gate.
  - Analytics fixed: `interviewRate` and `offerRate` derived from application status (not the dead `callbackReceived` path). `resumePerformance.callbackRate` uses status too.
  - Analytics KPIs extended: added Offer Rate tile, renamed Interview Rate label.
  - **Interview Mode Integration**: A dedicated "Interview Mode" button in the application details modal and direct shortcut links on Kanban cards in the Interview stage to open the pre-loaded split-screen context screen.
- **UI Gaps Surfaced (Sprint 6 Complete)**:
  - **Manual Resume Editing**: Edit tailored summary directly from the expanded Resume Card in `ResumeTailorPage.tsx` with dynamic save triggering `PUT /resumes/:id`.
  - **Reusable Resume Selection**: Automatically queries `GET /resumes/reuse` to pre-populate default tailored resume selection dropdown in tracker card creation modal.
  - **Attach Resume to Job**: Exposes inline Link Resume selectors on the `JobsPage` details view calling `PATCH /jobs/:id/attach-resume`.
  - **Crawl Source Registration**: Exposes a "Register Source" form modal and trigger in the health matrix panel calling `POST /search/sources`.
- **Test Suite**: 332 tests — 276 server across 42 files (40 in `src/tests/`, 2 in `src/services/ai-provider/__tests__/`: search engine, auth/HTTP-auth, security utils, profile/application workflows, ATS scoring v2 + golden regression + schema persistence, keyword scorer, skill IDF, score cache, rescore, live-discovery connectors/poller/seed/admin, API keys + extension flow + revocation + log-redaction, delete cascade, error correlation, ghost-listing golden cases + sweep + ranking demotion, registration gate, SSRF pinned lookup, static 5xx error surface, admin-key compare/length/limiter, feed pagination bounds, connector fetch deadline) + 26 extension (manifest, platform registry, detector/extractor fixtures) + 30 client across 8 files (auth smoke, cross-tab silent-refresh lock, the C-1 drawer-shell contract, the shared Radix Modal, the tracker delete confirmation dialog, Jobs/Profile/Tracker page gates).

## Partially Done

- Resume tailoring: summary rewrite, bullet prioritization, project selection exist; deeper skill/bullet relevance ordering is JD-graded since #8 (tailor-ranking.ts).
- ATS scoring: engine v2 (2026-09-27) — synonym-aware graded-credit keyword phase, IDF distinctiveness weighting, golden-score regression fixtures, score cache, `POST /resumes/:id/rescore`. Remaining gap: calibration against real application outcomes.
- Analytics: outcome metrics now meaningful; time-series + score-cohort views shipped in #10 (current-status retrospective - no status-history ledger exists). Remaining gap: calibration of ATS bands against interview outcomes needs production volume.
- Profile: project tag editing is functional and uses visual tag inputs.

## Remaining MVP Work

> The authoritative, prioritized list is [docs/project/roadmap.md](./roadmap.md). The items below are the small residual gaps noted during the MVP build; the roadmap there supersedes and expands them.

1. **Tag editing visual enhancements**
   - Further CSS style matching for custom tag layouts.

2. **Mock tests**: edge-case crawler failure scenarios added in #11 (`fetch-edge-cases.test.ts`); adapter error paths likewise. Remaining: E2E is a single smoke spec - extend per journey as needed.
   - Edge case crawler failure scenarios.

Largest strategic gaps (from the competitor audit): empty search index at first run, no browser extension for auto-tracking/capture, single resume template, no cover letter. See docs/project/roadmap.md Tiers 1–2.

## Out Of Scope For MVP

- Auto-apply bots
- LinkedIn/Indeed scraping
- Interview prep generator
- Salary negotiation AI
- Team or enterprise features

## Feature Status Matrix

| Area                             | Planned / In Scope                               | Present in Code | User Can Access via UI | Notes                                                                  |
| -------------------------------- | ------------------------------------------------ | --------------: | ---------------------: | ---------------------------------------------------------------------- |
| Authentication                   | Register, login, refresh, logout, current user   |             Yes |                    Yes | Works through `LoginPage`, `RegisterPage`, and silent refresh handling |
| Dashboard                        | Main landing dashboard                           |             Yes |                    Yes | `DashboardPage` is present                                             |
| Profile basics                   | Skills, experience, projects                     |             Yes |                    Yes | Fully editable in `ProfilePage`                                        |
| Profile education                | Education CRUD                                   |             Yes |                    Yes | Fully functional in `ProfilePage` tabs                                 |
| Profile certifications           | Certification CRUD                               |             Yes |                    Yes | Fully functional in `ProfilePage` tabs                                 |
| Job creation                     | Manual JD entry                                  |             Yes |                    Yes | `JobsPage` / job route UI                                              |
| Job parsing                      | AI JD parsing                                    |             Yes |                    Yes | Accessible through job/resume workflows                                |
| Resume tailoring                 | Tailored resume generation                       |             Yes |                    Yes | `ResumeTailorPage`                                                     |
| ATS scoring                      | Match score, missing skills, action items        |             Yes |                    Yes | Visible in tailor flow and resume views                                |
| PDF export                       | Generate and download resume PDF                 |             Yes |                    Yes | Available from tracker and tailor pages                                |
| Application tracker              | Create application, Kanban board, status updates |             Yes |                    Yes | `TrackerPage` and `CreateApplicationModal`                             |
| Tracker outcomes                 | Callback, rejection reason, offer details        |             Yes |                    Yes | Outcomes tab is in the detail modal                                    |
| Reminder completion              | Mark reminders complete                          |             Yes |                    Yes | In tracker modal                                                       |
| Interview mode page              | Split interview preparation page                 |             Yes |                    Yes | Fully wired via Detail Modal and Kanban card links                     |
| Analytics dashboard              | KPI tiles and metrics                            |             Yes |                    Yes | `AnalyticsPage`                                                        |
| Search engine ingestion          | URL ingestion and paste ingestion                |             Yes |                    Yes | Accessible via Jobs search page                                        |
| Search deduplication             | L1/L2/L3 dedupe                                  |             Yes |   No direct UI control | Internal pipeline behavior                                             |
| Search ranking                   | Relevance ranking, skill match boosts            |             Yes |                    Yes | Visible through search results                                         |
| Saved searches                   | Save search criteria                             |             Yes |                    Yes | Search alerts/settings UI                                              |
| Alerts inbox                     | User alerts and unread state                     |             Yes |                    Yes | Present in jobs/search UI                                              |
| Watches                          | Custom company/title watches                     |             Yes |                    Yes | Exposed in search settings UI                                          |
| Discover feed                    | Curated feed                                     |             Yes |                    Yes | Search/discovery area                                                  |
| Cleanup / stale job verification | Link checks, stale deactivation                  |             Yes |                    Yes | Triggered from jobs/search quality UI                                  |
| Quality dashboard                | Source trust, verification, metrics              |             Yes |                    Yes | In `JobsPage` quality dashboard tab                                    |
| Manual Resume Editing            | Edit tailored summary content                    |             Yes |                    Yes | Editable from Resume Card inside ResumeTailorPage                      |
| Reusable Resume Lookup           | Automatically fetch recent resume                |             Yes |                    Yes | Pre-populates default option in Tracker modal                          |
| Attach Resume to Job             | Link tailored resume to ingestion job            |             Yes |                    Yes | Embedded selector inside Job detail panel                              |
| Create Search Source             | Form to add crawler registry sources             |             Yes |                    Yes | Registered from Quality Dashboard matrix header                        |
| Test coverage                    | Integration tests for search/workflow            |             Yes |                     No | Internal verification only                                             |

_Matrix semantics: "Present in Code" / "User Can Access" mean a wired route/UI exists in the tree — they do not imply test coverage. The measured verification surface lives in the Verified block and the Tests row below._

## Honest Completion Estimate

| Area                  | Completion |
| --------------------- | ---------- |
| Project setup         | 95%        |
| Auth & Sessions       | 95%        |
| Profile               | 92%        |
| JD Ingestion / Search | 95%        |
| Resume tailoring      | 85%        |
| ATS scoring           | 85%        |
| Application tracker   | 95%        |
| PDF export            | 90%        |
| Analytics             | 75%        |
| Tests                 | 75%¹       |

¹ Measured surface (2026-10-05 gate): server 276 tests / 42 files over a CI coverage floor of 55/50/59/55 (statements/branches/functions/lines) across services+middleware+utils+controllers+routes, measured 62.2 stmts / 71.5 branch / 65.9 funcs / 62.2 lines; client 30 tests / 8 files (auth-page smoke, the cross-tab silent-refresh lock, the C-1 drawer-shell contract, the tracker delete confirmation dialog, render-and-interact gates for the three highest-churn pages); extension 26 fixture tests / 3 files. No Playwright E2E yet; the extension real-DOM pass is an open manual step.

Overall MVP completion: approximately **91%**.
