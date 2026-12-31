# JobTailor — Prioritized TODO Plan

> Last updated: 2026-12-30 (checklist updated: Sprints D+E done, #13 pre-flight done/platform pending, audit 41->14. Rezifi programme merged: new items #17-#24, #14 expanded into the extension copilot, gated items #24; earlier: #16 ghost-listing added to Tier 2 above #6, index/sprints/dependency map re-sequenced)
> Prior note: Tier 1 complete; security-audit remediation tier added.
> Source: post-audit of MVP status, sprint checklists (1–6), feature gaps, and competitor analysis (Teal, Huntr, Jobscan, Simplify, RemoteHunt, Happpy Agent/Uplers, LoopCV, AIHawk; Rezifi feature audit 2026-12-30 - see #17-#24 and #14).
> Ordering principle: **must-have before nice-to-have; product viability before polish.**

---

## How To Read This

| Tier                         | Meaning                                                                      |
| ---------------------------- | ---------------------------------------------------------------------------- |
| **TIER 1 — MUST HAVE**       | The product is meaningfully broken or worthless without these. Do first.     |
| **TIER 2 — IMPORTANT**       | Competitive parity and the biggest value-adds. Rivals monetize these.        |
| **TIER 3 — QUALITY & DEPTH** | Makes good features great. Valuable but nothing breaks without them.         |
| **TIER 4 — POLISH**          | Usability and surface improvements.                                          |
| **TIER 5 — SHIP**            | Production readiness.                                                        |
| **TIER 6 — FUTURE**          | New product tracks, built on the foundation above.                           |
| **QUICK WIN**                | Trivial effort, pulled out of tier ordering because it costs almost nothing. |

Item numbers are stable IDs assigned when the item was created, not ranks — so the
Priority Index stays readable after re-ordering. Row order in that table, and the
sprint order in **Execution Order**, carry the actual priority.

---

## Priority Index (single glance)

| Rank | Tier      | Feature                                                                                                      | Effort  |
| ---- | --------- | ------------------------------------------------------------------------------------------------------------ | ------- |
| 0    | Quick Win | Fix stale docs                                                                                               | 30 min  |
| 1    | MUST      | ✅ Live job discovery — seed the empty index                                                                 | 8 h     |
| 2    | MUST      | ✅ Chrome Extension — code complete (2 sub-items open)                                                       | 15–20 h |
| 3    | MUST      | ✅ ATS Scoring upgrade (60% → 85%)                                                                           | 8–12 h  |
| 4    | IMPORTANT | Resume template library - DONE 2026-12-30                                                                    | 6 h     |
| 5    | IMPORTANT | Cover letter generator - DONE 2026-12-30                                                                     | 4 h     |
| 16   | IMPORTANT | ✅ Ghost-listing detection and tagging (shipped 2026-09-30)                                                  | 5–7 h   |
| 17   | IMPORTANT | Design-preserving DOCX tailoring (extends #4/#8) - DONE 2026-12-30                                           | 20-28 h |
| 18   | IMPORTANT | Tailoring review UX: per-line accept/dismiss + one-click fixes - DONE 2026-12-30                             | 12-16 h |
| 20   | IMPORTANT | Public no-signup ATS checker (gated on #13)                                                                  | 10-14 h |
| 6    | IMPORTANT | Email digest recommendations - DONE 2026-12-30                                                               | 6–8 h   |
| 7    | IMPORTANT | UI onboarding fixes - DONE 2026-12-30                                                                        | 2–3 h   |
| 8    | QUALITY   | Resume tailoring depth - DONE 2026-12-30                                                                     | 4–6 h   |
| 9    | QUALITY   | Real ATS emulation (parsable check) - DONE 2026-12-30                                                        | 8 h     |
| 10   | QUALITY   | Analytics depth - DONE 2026-12-30                                                                            | 4–6 h   |
| 21   | QUALITY   | Feed scale-up: more connectors incl. India boards (extends #1) - DONE 2026-12-30                             | 16 h    |
| 11   | QUALITY   | Testing gaps - DONE 2026-12-30                                                                               | 4–6 h   |
| 12   | POLISH    | Kanban DnD, filters, quick preview, loaders - DONE 2026-12-30                                                | 8–12 h  |
| 22   | POLISH    | Gamification: daily goals, points, badges, seasons                                                           | 16-22 h |
| 13   | SHIP      | Production deployment verification (pre-flight done; platform pending)                                       | 4–6 h   |
| 14   | FUTURE    | Extension copilot v2/v3: capture, autofill, queue, attach - DONE (code) 2026-12-30, manual DOM phase pending | 48-60 h |
| 19   | FUTURE    | Learned answers vault (feeds #14 autofill) - DONE 2026-12-30 (vault/API/UI; extension hook lands with #14)   | 12-16 h |
| 23   | FUTURE    | Google Docs import/export (needs #17) - DONE 2026-12-30                                                      | 12-16 h |
| 15   | FUTURE    | JobPilot referral agent - DONE 2026-12-30 (contacts, finder, composer, Gmail, tracking)                      | 20–30 h |

---

# TIER 0 — QUICK WIN (do immediately, costs nothing)

### 0. Fix Stale & Misleading Docs - 30 min - DONE (2026-09-25)

**Goal:** Stop the documentation from misrepresenting the project - a new reader should get the true status from `README.md` and `docs/archive/architecture.md` at first glance.

**Context:** The docs lagged reality: `architecture.md` still claimed "no tests", "PDF route pending", and a "fallback score of 75", while the code already had a test suite, a wired PDF export, and a newer scoring engine. `README.md` also understated the test count and phase 5-9 status. Low value per item, but only 30 minutes - and wrong docs actively mislead every future decision.

**When it's done:**

- [x] Update `README.md` - correct test count (9 files, 50+ tests at that time), phases 5-9 status, "PDF export is wired"
- [x] Update `docs/archive/architecture.md` - remove outdated claims ("no tests", "PDF route pending", "fallback score of 75")

**Exclude:**

- No code changes of any kind - docs-only fix
- No full documentation restructure or rewrite (that came much later, in the AISDLC cleanup `451e606`)
- No re-measurement beyond stating the then-current facts

**Verify:**

- Both checkboxes `[x]` with DONE date 2026-09-25 recorded in the item heading
- Claims cross-checked against code: PDF route actually wired, tests actually present, scoring fallback actually replaced. Re-verified 2026-12-30: README states PDF export operational via `POST /resumes/:id/pdf`, and the archived architecture doc contains none of the three stale phrases
- Note: the "9 files, 50+ tests" figure is a 2026-09-25 snapshot - later baselines supersede it in `docs/project/status.md`; re-measure with `npm test` before quoting any count today
- Re-measured 2026-12-30 (Tier 0 completion): `npm test` = 567 passed (client 255/106 files, server 277/42 incl. auth+job rerun 17/17 after binary-download hook timeouts, extension 35/4); README + `docs/project/status.md` baselines refreshed; stale phrases remain only as historical quotes in this item

---

# TIER 1 — MUST HAVE

_Without these, the product's core promise does not hold. Ordered by severity of the gap._

---

## 1. Live Job Discovery — Seed the Empty Index (8 h) ✅ DONE (2026-09-26)

**Why this is #1:** the search engine is best-in-class but `CanonicalJob` starts **empty at signup**. Every search, feed, watch, alert, and future digest returns nothing. A new user's first impression is a dead product. RemoteHunt, Jobright, and Teal hook users with live listings on day one — this is the single largest gap between what we built and what anyone can use.

Every other discovery feature depends on this. Nothing downstream works on an empty index.

**Executed as `docs/superpowers/plans/2026-09-26-live-job-discovery.md` (14 tasks).** 4 API connectors (Greenhouse, Lever, Ashby, RemoteOK), poller service with concurrency cap + circuit breaker + trust decay via existing `CleanupService`, admin surface gated by `x-admin-key` with Zod companyId validation, 23-item seed JSON + CLI bootstrap, GitHub Action cron. `IngestionService.ingestJob` widened to accept `api_connector` sourceType with a fast path that skips the LLM. E2E smoke covers seed → poll → search. 40 new server tests added (suite 77 → 117).

- [x] Connectors for public career-page APIs — Greenhouse, Lever, Ashby all expose public JSON job feeds per company
- [x] RSS feed ingestion for job boards — implemented via the RemoteOK firehose connector
- [x] Open remote-job APIs (RemoteOK-style)
- [x] Scheduled crawl runner — reuse existing ingestion pipeline, dedup (L1/L2/L3), and source trust scoring
- [x] Source registry entries + sensible trust defaults per connector type
- [x] Verify the existing search/feed/alert pipeline returns real results end-to-end against seeded data

---

## 2. Chrome Extension — Auto-Track Applications (15–20 h) ✅ CODE COMPLETE (2026-09-27) — 2 open sub-items below

**Why this is #2:** the tracker only has value if applications actually land in it. Today that requires the user to remember to add each one manually — the single biggest reason tracking tools get abandoned. This makes the tracker **self-fill**, which compounds the value of analytics, outcomes, interview mode, and everything already built.

**Loop:** user applies on a job platform → extension detects the submission → popup asks "Add this to JobTailor tracker?" → `POST /applications/from-extension` → appears on the Kanban board.

**Executed as `docs/superpowers/plans/2026-09-26-chrome-extension-auto-track.md` (17 tasks).** Per-user revocable API keys (`jtk_…`, hashed at rest) with JWT-protected issue/list/revoke; idempotent upsert endpoint (jobLink → company+title/60d → create; `(userId, jobId)` unique index prevents dupes); MV3 extension with platform registry, 4 detector+extractor pairs on synthetic-fixture tests (incl. script-injection resistance), confirm-by-default popup, options page with always-add opt-in and a 401-vs-400 connection probe. 27 new tests; extension is loadable from `apps/extension/dist`.

- [x] Extension scaffold — Manifest V3, content scripts, background service worker, auth with JobTailor server (new `apps/extension/` package)
- [x] Platform detectors — Greenhouse, Lever, Ashby, Workday (URL pattern + DOM signature per platform). **LinkedIn + SmartRecruiters: deliberate v1 non-goals** (ToS/modal complexity; tenant-variable DOM) → moved under v2
- [x] Application submission detection — confirmation pages, "thank you" screens, SPA route changes via MutationObserver + popstate/hashchange
- [x] Job data extraction — company, title, JD text, URL from page DOM (Ashby blob read as text, never executed)
- [x] Popup UI — job preview card + "Add to JobTailor" / "Skip"; textContent-only rendering
- [x] API bridge — `POST /applications/from-extension` with x-api-key auth, `{ platform, sourceUrl, companyName, jobTitle, jdRawText, detectedAt }`
- [x] Match detection — URL first, company+title within 60 days second; re-fires never duplicate
- [x] Settings page — API key + URL, per-platform tracked/always-add toggles, connection probe
- [ ] Manual real-DOM verification: load `dist/` unpacked, apply to a live posting on each platform (fixtures pin our assumptions, not their DOMs)
- [x] Web UI affordance ✅ **Shipped 2026-12-02** — `Settings → API keys` page (`/settings`, sidebar nav) lists prefix/last-used/revoked, issues with one-time raw display + copy, revokes. curl path remains as fallback.

---

## 3. ATS Scoring Upgrade — 60% → 85% (8–12 h) ✅ DONE (2026-09-27)

**Why this is #3:** this is the weakest feature in the core loop and the core loop's whole premise is "know how well you match before you apply." A weak score undermines every downstream decision — tailoring, comparison, analytics cohorts.

**Executed as `docs/superpowers/plans/2026-09-27-ats-scoring-upgrade.md` (9 tasks).** Golden-score regression file pinned v1 first; keyword phase v2 = synonym-aware graded credit (exact 1.0 / synonym 0.9 / token-subset 0.75 + section-spread bonus) reusing the search feature's `skill-matcher.ts`, with IDF distinctiveness weighting from the CanonicalJob corpus (graceful empty-corpus degeneration). Recorded deltas: "TS"→TypeScript 50→95, "SRE"→Site Reliability 0→100, exact-match cases unchanged. In-process score cache (LRU 200 / TTL 1h, engine-version-keyed, degraded never cached) on quick-ats-check; `POST /resumes/:id/rescore` compares without overwriting. Latent bug fixed: `semanticScoreDegraded` was never persisted (missing from the Mongoose schema). Weights and the never-fabricate degraded policy untouched.

- [x] **Golden-score regression file first** — safety net before touching any formula (`ats-golden-cases.json`, 4 cases, v1→v2 deltas recorded)
- [x] Replace token-set keyword match with TF-IDF/BM25 — delivered as graded credit + corpus IDF (required 2× / preferred 1× weights kept)
- [x] Share the search synonym map into scoring — `skill-matcher.ts` now used by search, alerts, AND scoring
- [x] Score caching keyed on (resume version, parsed JD) hash — key also includes engine version
- [x] Re-score endpoint — `POST /resumes/:id/rescore` compares new engine output against stored versions without overwriting

---

# TIER 1.5 — SECURITY (full-app audit 2026-09-27, remediation in progress)

_Four parallel read-only domain audits. H1–H5 fixed and test-pinned 2026-09-27; the rest are ranked open items. Evidence: `docs/project/status.md` § Security Audit._

**Fixed:** H1 log redaction of `x-api-key`/`x-admin-key` · H2 key revocation on password change/reset + deactivated-owner refusal · H3 Greenhouse content enrichment + zero-ingested = source failure · H4 `Job.savedAt` persistence · H5 job-delete cascade.

- [x] **Test gap (H4)** ✅ **Closed 2026-12-02** — `savedAt` now asserted through the HTTP `createJob` path (`tests/job.test.ts` `persists savedAt through the HTTP createJob path`), not just `Job.create`. Controller still relies on schema default (correct).

- [x] **H6** ✅ Fixed 2026-09-30 — `performSilentRefresh` now runs inside a named Web Lock (`jobtailor:silent-refresh`) with a mutex-only fallback when the API is missing, so a second tab waits instead of replaying a rotated token and tripping reuse detection into revoking all sessions. VerifyEmailPage's auto-retry is capped at 3 attempts.
- [x] **H7** ✅ Fixed 2026-09-30 — `REGISTRATION_MODE` (`open`|`allowlist`|`closed`) + `REGISTRATION_EMAIL_ALLOWLIST`, read per request, gate `POST /auth/register` with 403 `REGISTRATION_CLOSED` / `EMAIL_NOT_ALLOWED` before any user is created; unknown mode fails closed and is rejected at boot. Default stays `open`, so **a deployment must set it** (still a launch checklist item under #13).
- [x] **H8** ✅ Fixed 2026-09-30 — `safeFetchText` no longer resolves twice: `resolveSafeTarget` returns the addresses that passed validation and the request is dialed through `createPinnedLookup`, a `lookup` that can only answer from that set (SNI keeps the original hostname via `servername`), re-pinned per redirect hop and failing closed on an empty set. Transport moved from `globalThis.fetch` to Node's own `http`/`https` (undici is not a dependency), with the 2 MB cap and gzip/deflate/br decoding carried over. Mutation-checked: dropping the pinned lookup fails 2 of 9 tests.
- [x] **H9** ❌ **Retracted 2026-10-05 — the finding was false and no code was changed.** It claimed zustand `persist` was configured without a `partialize`, so `accessToken` was being serialized to localStorage and readable by any XSS. Reading the whole file disproves it: `persist(` is at `stores/authStore.ts:28` and its options block at `:96-102` does define `partialize: (state) => ({ user: state.user, sessionExpired: state.sessionExpired })`, so only the user object and the expiry flag are persisted. The comments at `services/api.ts:34`, `services/api.ts:45` and `stores/authStore.ts:37` are accurate, as is the development-guide checklist. Residual exposure: none. The mistake was an inference of absence from a partial read (the options block sits past the line range that was inspected) — recorded so future audits read configs to their end before claiming an option is missing. One side-finding from that same pass is real and stays: Node 25's native `localStorage` shadows jsdom's and throws unless `--localstorage-file` is set, so client tests must install an in-memory Storage before importing the store (see `apps/client/src/tests/refresh-lock.test.ts`).
- [ ] **M-batch** M1 `trust proxy` config · ~~M2~~ ✅ **Fixed 2026-10-05** — static 5xx bodies in the controllers. The audit listed four echo sites; the real count was **ten**: `search.controller.ts` ingest, `job.controller.ts` JD parse, four in `resume.controller.ts` (generate, PDF, profile-resume create, profile-resume update) and four in `analytics.controller.ts` (click, feedback, dashboard, trust update). The ingest one was the SSRF oracle, and the profile-resume pair leaked Mongoose `Cast to ObjectId … for model "Resume" at path "userId"` with the offending value. `middleware/error-handler.ts:156-164` keeps its dev-only leak on purpose. Pinned by `tests/error-surface.test.ts` (10 cases). · ~~M3~~ ✅ **Fixed 2026-10-05** — `admin-auth.ts` now compares SHA-256 digests with `timingSafeEqual` (no length or first-differing-byte signal), `validateConfig` rejects a set-but-short `<32`-char `SOURCE_POLL_ADMIN_KEY` at boot while unset still boots (routes answer 503), and `/api/v1/admin/*` gained a 10/minute limiter. Pinned by `tests/admin-auth-hardening.test.ts` (7 cases). · ~~M4~~ ❌ **Closed as won't-fix 2026-10-05** — Cloudinary `type: "private"` for raw uploads is only readable through a signed URL (`access_mode` + `res_sig`), and the client does `window.open(pdfUrl)` (`ResumeTailorPage.tsx:114`, `TrackerPage.tsx` likewise), so flipping it without signing breaks every resume download. The signing scheme cannot be verified here — the repo ships only placeholder Cloudinary credentials. Residual risk is a leaked URL for an asset whose `public_id` is already `…_${Date.now()}`-randomized, with no listing endpoint and no `eager` transform. Reopen only as part of serving PDFs through an authenticated endpoint. · ~~M5~~ ✅ **Fixed 2026-10-05** — `/search/feed` was the only list route reading `page`/`limit` through bare `parseInt(...) || default` (`feed.controller.ts:9-10`); it now runs through `validateQuery` with the same bounds as `jobListQuery` (`page ≥ 1`, `1 ≤ limit ≤ 100`, defaults `1`/`20`), so malformed input is a `400 VALIDATION_ERROR` instead of a silent reinterpretation, and an unbounded `limit` can no longer ask for the whole scored set. Stated precisely: pagination happens in memory over an already-scored candidate set (`feed.service.ts:170-171`), so this bounds **response size**, not query cost — the scoring pass is unaffected and remains the real cost driver. Pinned by `tests/feed-query-validation.test.ts` (12 cases; removing `.max(100)` fails exactly one). · ~~M7~~ ✅ **Fixed 2026-10-05** — all six connector `fetch()` sites (`ashby.ts:27`, `greenhouse.ts:48/:67/:106`, `lever.ts:28`, `remoteok.ts:38`) went through `utils/connector-fetch.ts`, which attaches `AbortSignal.timeout(CONNECTOR_TIMEOUT_MS)` (default 10 000, read per call so a deploy can retune). Scope stated honestly: the poller's `errorCount` `$inc` and circuit-breaker threshold already existed and were already tested — they simply never fired, because a stalled connector never rejected. Now it does. Pinned by `tests/connector-timeout.test.ts` (7 cases; the stub honours the signal the way real fetch does, and deleting the `signal` from the helper fails 6 of them). The greenhouse detail path keeps its designed behaviour: an aborted detail skips that job and it is retried on the next poll. · ~~M8~~ ✅ **Fixed 2026-12-02** — concurrent `ingestJob` colliding on unique `dedupeKey` returns the winner (refresh `lastSeenAt`/`isActive`) instead of surfacing E11000 (`ingestion.service.ts`). · ~~M9~~ ✅ **Fixed 2026-12-02 (partial)** — parallel `createApplication` maps E11000 back to `409 APPLICATION_EXISTS` with winner id; `getOrCreateProfile` is now an atomic upsert. Resume `version = count+1` still has no unique guard — concurrent generates can duplicate version numbers (no crash, confusing labels; needs a version counter or unique index). · M10 wire gitleaks into pre-push/CI (verified 2026-10-05: `gitleaks.toml` is referenced by no workflow or hook, so no secret scan actually runs) · M11 extension: `storage.local` for key + https-only `apiBase` · M12 detector structural confirm signals · **Verified 2026-12-30 (`fix/npm-audit`): M1 trust-proxy, M9 version guard + retry, M10 gitleaks CI/pre-push, M11 storage.local + https-only api-base are done in code (roadmap had gone stale); M12 heading-scoped markers + per-tab pending drafts shipped 2026-12-30 (extension hardening). L-batch code remainders closed 2026-12-30 (`fix/residual-cleanup`): feedback dedup + rate limits (owner-auth kept, decision recorded), resumeId/jobId shared-types alignment, feed dedupe URL boundary fix, queryKeys drift cleanup, ingestion salaryRange threading (Lever numeric; Ashby text deliberately unmapped). npm breaking-major residuals (14) remain separate upgrade branches.**
- [ ] **L-batch** ~~Zod on `PUT /jobs/:id`~~ ✅ (jobUpdateSchema) + profile DELETE params · ~~escape `$regex` host in ingestion~~ ✅ (escapeRegex + regression test) · admin-gate feedback/click · ~~rollback `Job.status` on application delete~~ ✅ · `resumeId` interface nullability · feed URL normalization · ~~extension sourcemap prod policy~~ ✅ (dev-watch only sourcemaps) · ~~pin GH Actions~~ ✅ (commit SHAs) · ~~gitignore `.qoder/`+`.zcode/`~~ ✅ (already in .gitignore) · queryKeys drift · `npm audit fix` (2026-12-30 measured 41 = 8C/17H/16M; non-breaking fix -> 14 = 5C/3H/6M; residuals need breaking majors - mongoose 9, nodemailer 11, vitest 5, happy-dom 21, jsdom 31 - separate upgrade branches)

Effort: **H6-H8 shipped 2026-09-30**; **H9 retracted 2026-10-05** (false alarm - token store already narrows persistence with `partialize`, so it costs nothing); **M2+M3 shipped and M4 closed 2026-10-05; M5/M7 shipped same day; M8/M9 done 2026-12-02 (M9 guard verified in code 2026-12-30)**. Remaining: M12 marker substance (extension hardening before #14) and L-batch leftovers (admin-gate feedback/click decision, resumeId nullability/shared-types drift, feed URL normalization check, queryKeys drift) ~3-5 h. The H7 deployment config (`REGISTRATION_MODE` must not stay `open`) remains the Tier-1.5 prerequisite for Tier 5 (#13 platform steps).

---

# TIER 2 — IMPORTANT (competitive parity, high value per hour)

_Nothing is broken without these, but every serious competitor has them._

---

## 4. Resume Template Library (6 h) - DONE (2026-12-30)

**Why:** our PDF output is one plain template. Rezi/Teal/Jobscan win on how the resume _looks_, and a user's perception of product quality is set by the artifact they actually send out. This is the cheapest visible quality upgrade.

- [x] 5 professional Puppeteer HTML templates (classic/modern/minimal/professional/compact in `resume-templates.ts`, verified by rendered-PDF screenshots 2026-12-30)
- [x] Theme/template picker on the tailor page, stored per resume version (`templateId` - shared-types + model enum/default classic + Zod on generate/create/update; pre-generation picker + per-card switcher via existing PUT)
- [x] Template applied to existing PDF export path (`POST /resumes/:id/pdf` resolves the stored template; legacy resumes without one render classic)

---

## 5. Cover Letter Generator (4 h) - DONE (2026-12-30)

**Why:** the cheapest big win in the whole plan. Reuses the JD parse + tailoring engine + LLM stack that already exist — no new infrastructure. Teal, Jobscan, and AIHawk all monetize this.

- [x] `POST /applications/:id/cover-letter` - profile + parsedJD -> tailored letter, truth-bounded (structured AI output Zod-validated; deterministic profile-only fallback on provider failure; 404 ownership / 400 JD-not-parsed guards)
- [x] Stored on Application (`coverLetter` field), editable inline (Tracker detail modal Cover Letter tab: generate / edit / save)
- [x] Exported as PDF via the template engine from #4 (linked resume stored template; `POST /applications/:id/cover-letter/pdf`)

---

## 17. Design-Preserving Resume Tailoring - DOCX In-Place (20-28 h) - DONE (2026-12-30)

**Why (Rezifi parity):** Rezifi tailors the user's own Word/Google Doc - fonts, photo, colours and layout survive, only words change, master never overwritten. Ours re-renders in our own template (#4), discarding the user's design - the single biggest tailoring gap vs Rezifi. #4 stays for the PDF path; #17 is the preserve-your-design path. Both feed the same Resume version model (ADR 0002).

- [x] **Spike first (4 h):** - DONE: `pizzip` + `fast-xml-parser` preserveOrder (pure JS, no install scripts) chosen in ADR 0003; fidelity proven on synthetic fixtures (photo/table/hyperlink/run-split words) - only w:t text changes, every other part byte-identical
- [x] Upload .docx as a resume source beside the existing PDF-to-profile import; store the original as the immutable master for this path - DONE: `POST /resumes/upload-docx` (Cloudinary raw like PDF upload, text extracted into the profile via the shared parser/upsert path) + DOCX acceptance in ResumeUploadModal
- [x] AI edit plan over text runs only (summary, bullets, skills): truth-bounded like summary rewrite, Zod-validated, never invents facts not in profile/JD evidence - DONE v1 deterministic: replacements derive from the ranked structured sections (review-aware at render time); AI wording edits deferred behind the same paragraph-inventory interface (documented in ADR 0003)
- [x] Download tailored .docx as a new job-specific version; master file + version untouched (ADR 0002), tailored version linked to the application per FR9 - DONE: `POST /resumes/:id/docx` renders from master + current sections into a new version (Export DOCX on the tailor page); master hash unchanged in tests
- [x] PDF input falls back to the structured path (#4 templates) and is labelled as re-templated - DONE: unchanged behaviour; DOCX export is the preserved-design path, PDF export the re-templated one
- **Done when:** fixture DOCXs (photo, tables, hyperlinks, styled headings) round-trip with text-only diffs, pinned by tests. **Depends on:** #8 tailoring inputs. **Feeds:** #18 (review UX over these edits), #23 (Google Docs shape).

---

## 18. Tailoring Review UX - Per-Line Accept/Dismiss, One-Click Fixes, Projected Score (12-16 h) - DONE (2026-12-30)

**Why (Rezifi parity):** Rezifi shows every edit inline for accept/dismiss and offers one-click fixes with a projected score. Ours regenerates wholesale and rescoring is after-the-fact - the user cannot review or steer individual lines.

- [x] Diff view master-vs-tailored per section/line (summary, bullets, skills) with accept/dismiss per edit; dismissed edits excluded when the version is saved - DONE: `buildReviewDiff` + `applyReviewDecisions` (`pages/tailor/review.ts`), `TailorReviewPanel` on ResumeTailorPage saves through the existing PUT contract
- [x] One-click fix per missing/weak skill line: suggested rewrite (truth-bounded - only from profile evidence), previewed before applying - DONE v1 deterministic: synonym/evidence search over profile skills+bullets offers emphasize-skill/emphasize-bullet move-to-front actions, previewed on the working copy with honest projected deltas; no-evidence skills get no fabricated fix. LLM wording rewrites remain a follow-up
- [x] **Projected score dry-run:** run the ATS scorer over the preview without persisting (no cache pollution, engine-version key applied), show current -> projected - DONE: `POST /resumes/projected-score` calls `scoreATS` only (no cache read/write, no persistence), rate-limited 60/min
- [x] Accept -> persist + existing POST /resumes/:id/rescore confirms; dismiss -> text byte-identical to before - DONE: golden tests prove projected == rescore-after-accept for identical content and dismiss-all reproduces master sections exactly
- **Done when:** golden test proves preview projected score == rescore after accept, and dismiss is a no-op on stored text. **Depends on:** #3 (done), #8. **Feeds:** #20 (checker fixes), #17 (review over DOCX edits).

---

## 16. Ghost-Listing Detection and Tagging (5–7 h)

**Plan:** `docs/superpowers/plans/2026-09-30-ghost-listing-detection.md` (9 tasks, TDD, with the measured live-payload evidence the design rests on).

**Why this is ranked here:** #1 seeded the index, so search, feeds, alerts and the planned #6 digest now all consume live listings — and our sweep actively _rewards_ ghosts. The cleanup pass pings the apply URL, gets a 200 OK, writes `verified` and **boosts** source trust by +0.01 (`cleanup.service.ts:161`), while every re-poll refreshes `lastSeenAt` and forces `isActive: true` (`ingestion.service.ts:163-169`) — so the 30-day stale cutoff (`cleanup.service.ts:58-79`) can never fire on a listing that is deliberately kept open forever. A months-old evergreen posting is currently the most trusted record we hold, and it costs the user a tailor + an application + weeks of waiting. Ranked above #6 because the digest multiplies whatever noise the index contains. Tier 2 not Tier 1: nothing breaks without it, and a wrong tag must never hide a real job.

**Signals — deterministic, computed from data already stored, no extra fetches, no LLM (the poll-time cost invariant holds). Shipped 2026-09-30 per the implementation plan; see the baseline measurement there (1,235 listings, 45 % older than 60 days by provider `postedDate`):**

- **Sighting span** — anchored on `postedDate ?? firstSeenAt` (provider age, not first-sighting time — a fresh index makes `firstSeenAt` useless). Threshold 60 d, 45 d for contract/internship.
- **Repost churn** — `findDuplicate` L2/L3 only match `isActive: true` (`deduplication.service.ts:54-72`), so a role re-posted after the previous record lapsed already lands as a second row with the same `(companyName, jobTitle, location)`. Countable through the existing compound index. Accruing signal: zero on day one, measured on every later sweep.
- **Evergreen copy** — regex on title/description: "always hiring", "ongoing pipeline", "we review continuously", rolling start dates.
- **Unchanged text** — `descriptionHashChanges === 0` **and** an actual re-sighting happened; never fires on a first sighting (a 0 counter with no history is not evidence).
- **Cross-source absence** — _deferred_: not part of the shipped scorer (the role appears on one source while sibling roles appear on two or more); revisit if repost churn proves too sparse.

**Prerequisite — ingestion correctness. ✅ DONE.** The duplicate branch now writes the incoming `description` + `descriptionHash` and increments `descriptionHashChanges` on every changed re-sighting (`ingestion.service.ts:163-179`), so drift is countable and the "unchanged" signal is honest. `salaryRange` persistence remains open (new rows still store `salaryRange: undefined`).

- [x] **Measure before weighting** — `apps/server/src/scripts/ghost-baseline.ts` over the seeded live index: 1,235 active listings; 555 (45 %) older than 60 days, 269 older than 120, by provider `postedDate`; 18 evergreen hits; repost churn and drift zero on day one (recorded in the plan's Baseline Measurement section).
- [x] **Golden regression file first** — `apps/server/src/tests/fixtures/ghost-golden-cases.json`, 7 hand-computed cases; weights are mutation-checked (span 0.45 → 0.5 fails 5 of 7).
- [x] `apps/server/src/services/ghost-job.service.ts` — pure `scoreGhostSignals(job, context) → { risk: 0–1, reasons: string[] }`, no DB writes, no LLM; plus `applyGhostScoring()` driven from the daily sweep (`jobs/stale-cleanup.job.ts`, cron 03:00) **after** the link check so only live listings get scored.
- [x] Fields on `CanonicalJob.model.ts` **and** `packages/shared-types`: `ghostRisk`, `ghostReasons: [String]`, `ghostEvaluatedAt`, `descriptionHashChanges`, `userGhostVerdict`.
- [x] Do **not** widen the `verificationState` enum — the sweep never touches `isActive`/`verificationState` (pinned by test). A ghost tag demotes; it never deletes.
- [x] Ranking only — relevance multiplied by `(1 − 0.5 × ghostRisk)` in search and feed; tagged listings stay reachable. Opt-in `hideGhosts=true` filter hides risk ≥ 0.6 and never untagged rows.
- [x] **User override wins** — `POST /api/v1/search/feedback` accepts `still_hiring`; `userGhostVerdict: 'real'` pins the risk at 0 and is honored by feed and by #6.
- [x] UI — amber chip with the server's reasons verbatim in both `JobsPage.tsx` result lists and the job-detail modal, a "still hiring?" dispute button, the "Hide likely stale" search toggle, and a per-source "Likely stale" column on the Quality Dashboard tab.
- [x] Docs — `docs/design/api-reference.md` documents the feedback enum, the new `CanonicalJob` fields and `hideGhosts`; the shared verification baseline is re-measured.

**Honest limits:** this cannot prove a listing is fake. Connectors give us no usable close date — Greenhouse exposes `application_deadline`, but it was `null` on all 9 live postings sampled on 2026-09-30, and its `updated_at` is identical across every job on a board, so neither can inform the score; `first_published` and sighting span are what we actually have. We get no employer intent, and one user's outcome history is a tiny sample. It ships as an advisory tag with visible reasons — anything stronger would be a fabricated claim. **Depends on:** #1 (done). Independent of H6–H8. **Feeds:** #6 (candidate list), #10 (per-source ghost rate), #15 (do not chase referrals on dead listings).

---

## 6. Email Digest Recommendations (6-8 h) - DONE (2026-12-30)

**Why:** turns the product from "open the app and search" into "jobs arrive to you." Builds directly on Tier 1 #1 (needs a populated index) and reuses `FeedService` + `email.service.ts`.

- [x] User preference model - `emailDigest: { enabled, frequency: 'daily' | 'weekly' | 'off', lastSent }` on User (subdoc + digestHistory capped at 200)
- [x] Recommendation engine - reuse `FeedService` ranking (skills + watches -> top 5 daily / 10 weekly, over-fetched 25 then filtered)
- [x] HTML digest template - job cards: title, company, location, seniority, match note, apply link (`buildEmailDigestHTML`, all fields escaped)
- [x] Scheduler/cron - in-process node-cron daily 09:00 + Mondays 09:00 (`jobs/email-digest.job.ts`, overlap-guarded like StaleCleanup)
- [x] Dedup - `digestHistory` per user; skip jobs already sent (feed already excludes tracker-imported)
- [x] Candidate quality - skip ghostRisk >= 0.6 unless `userGhostVerdict: 'real'` (`filterDigestCandidates`)
- [x] Preference UI + unsubscribe link in footer (Settings Email Digest card; HMAC-signed expiring token, `GET /auth/me/email-digest/unsubscribe`)

---

## 7. UI Onboarding Fixes (2-3 h) - DONE (2026-12-30)

**Why:** first-session friction is the cheapest churn to fix. These were the P0 items in `docs/archive/AWKWARD_UI_PATTERNS.md` and remain untouched.

- [x] Dashboard empty state - guided 3-step onboarding with links (Add job -> Paste JD -> Generate resume) shown only while isDashboardEmpty (utils/dashboardOnboarding.ts + components/dashboard/OnboardingStepsCard; established users unchanged)
- [x] Profile page - completion progress widget (bar + per-section checkmarks) - already built before #7 (ProfilePage weighted checks), verified 2026-12-30; no rebuild
- [x] Resume selection - group by type (job-specific vs profile) with clear labels in CreateApplicationModal (utils/resumeGroups.ts optgroups: Tailored for this job / Profile (master) resume / Other job resumes)

---

## 20. Public No-Signup ATS Checker (10-14 h)

**Why (Rezifi parity):** Rezifi's free /100 checker needs no account and deletes uploads within 24 h - it is their top-of-funnel. Ours is in-app and signed-in only. **Gate: #13 deployment verification lands first** - a public endpoint on an unverified deploy is not shippable.

- [ ] Anonymous flow: upload resume (PDF/DOCX/text, size-capped) + paste JD -> score, matched/missing skills, one-click fixes from #18 - no account, no JWT issued
- [ ] Ephemeral storage: dedicated collection with 24 h TTL index, auto-delete verified; checker data never copied into user tables; delete-on-completion honoured
- [ ] Abuse controls: strict per-IP rate limit, payload caps, hard daily AI-call budget per IP - the checker must not become a free side door around REGISTRATION_MODE economics
- [ ] Public page outside the auth guard with register CTA; privacy copy (24 h deletion, no training use) matches actual behaviour
- **Done when:** unauthenticated end-to-end curl + TTL deletion + rate-limit behaviour are test-pinned. **Depends on:** #13, #18. **Feeds:** acquisition for FR1 registration under llowlist|closed (checker stays anonymous, accounts stay gated).

---

# TIER 3 — QUALITY & DEPTH

_Makes good features great. Nothing breaks without them._

---

## 8. Resume Tailoring Depth — 85% → 95% (4–6 h) - DONE (2026-12-30)

- [x] Deeper skill relevance weighting - DONE: `tailor-ranking.ts` grades each profile skill vs the JD (exact 1.0 / synonym 0.9 / token-subset 0.75; required x100, preferred x60), plus JD category affinity (focusWeight x0.2, cap 20), seniority fit (+8 when years meet the level minimum), proficiency and highlight tie-breaks. Stable sort on copies; input never mutated.
- [x] Experience bullet ranking by semantic fit - DONE: bullets score required-term (+12) / preferred-term (+6) hits in the bullet text, weighted focus-tag credit (all focus areas; secondary tags earn partial credit), and JD-corpus token overlap (capped +15); ranked and capped per role, non-mutating (replaces the old primary-tag-only in-place sort).

---

## 9. Real ATS Emulation — Parsability Check (8 h) - DONE (2026-12-30)

**Why:** Jobscan's differentiator. Turns our score from "keyword-matched" to "verified machine-readable" — a genuinely stronger claim.

- [x] Parse our exported PDF back through a text extractor - DONE: `POST /resumes/:id/parsability-check` generates the PDF in-memory via the existing generator (new `generateResumePdfBuffer`, no Cloudinary upload) and extracts text with pdf-parse - the same extractor as profile upload, no new dependency.
- [x] Verify each section, heading, and skill survives machine extraction - DONE: pure verifier (`parsability.service.ts`) checks the rendered headings (Skills/Experience/Projects), every skill name, experience role/company and project name against normalized extracted text; result stored on `atsScore.parsability` (overall score untouched).
- [x] Surface "verified parsable" alongside the score; flag anything a real parser would lose - DONE: ParsabilityBadge on the tailor resume card (header pill + expanded issue list + re-check button). The first real end-to-end run also caught and fixed a genuine defect: h2 letter-spacing above 1pt made 4/5 templates extract headings as spaced glyphs ("S K I L L S"); reduced to 0.5-1pt and all 5 templates now verify.

---

## 10. Analytics Depth — 75% → 90% (4–6 h) - DONE (2026-12-30)

- [x] Time-series views - DONE: `GET /analytics/time-series` returns 12 zero-filled UTC-Monday buckets (applications, interviews, interviewRate, avgAtsScore) with explicit current-status labeling in the UI; WeeklyTrendPanel renders volume/rate/avg-ATS series.
- [x] Cohort analysis - DONE: `GET /analytics/score-cohorts` groups all-time applications by linked-resume ATS band (0-49 / 50-74 / 75+ / no-score) with interview/offer rates; ScoreCohortsPanel flags small samples (<10).
- [x] KPI tooltips - VERIFIED already shipped (AWKWARD #6): KpiCards benchmark/action tips + AnalyticsCharts stage/callback tips; #10 added a client test pinning them and extended the same tip pattern to the new panels.

---

## 11. Testing Gaps (4–6 h) - DONE (2026-12-30)

- [x] Edge-case crawler failure tests - DONE: `fetch-edge-cases.test.ts` (14 tests) pins non-JSON 200 bodies, wrong-shape payloads, greenhouse detail-403 skip, fetchJobDetail errors, and safeFetchText terminals (redirect loop, 403, empty body, SPA shell, timeout). Timeout/SSRF-pin/HTTP-throw were already covered (connector-timeout, url-guard-pinning, source-connectors); no production fixes were needed - every mode already throws/skips/empties sanely.
- [x] AI provider adapter unit tests - DONE: `provider-adapter-errors.test.ts` (8 tests) adds Nvidia structured output, per-adapter SDK-rejection propagation (adapters deliberately pass errors through unwrapped for manager fallback), malformed-JSON structured rejection, and empty-choices behavior. Happy-path mapping + fallback chain were already covered.
- [x] E2E smoke tests (Playwright) - DONE: `@playwright/test` harness apps/client/e2e (memory-Mongo + real API spawn + seeded verified user/parsed job/full profile; NODE_ENV must not be test or app.ts binds no port) and apps/client/smoke core loop login -> jobs -> tailor -> create application -> status to Interview. Green locally via system Chrome (PLAYWRIGHT_CHANNEL=chrome, 1 passed); separate CI job added (SHA-pinned, bundled Chromium install step) - first CI run still to be observed. Kept out of the turbo unit pipeline by design.

---

## 21. Job Feed Scale-Up - More Sources incl. India Boards (16 h initial, ongoing) - DONE (2026-12-30)

**Why (Rezifi parity):** Rezifi claims 200k+ jobs / 10k companies, re-checked daily. Ours polls ~23 seeded sources (#1). Index breadth is the feed/digest moat - but every source must be public-API/ToS-safe; no logged-in scraping.

- [x] Expand seed registry toward 200+ companies on existing public boards (Greenhouse/Lever/Ashby/RemoteOK-style APIs only); per-source trust defaults + circuit-breaker health visible on Quality Dashboard - DONE: 23 -> 200 verified sources (Greenhouse 102, Ashby 79, Lever 18, RemoteOK 1) via live validation sweeps (`scripts/validate-seed.ts`: 101 + 30 + 46 newly verified across three runs, dead tokens excluded with reasons, never seeded on guesswork)
- [x] India boards (Naukri, Indeed India, Internshala): per-source spike - public API/ToS verdict recorded in the PR; only ToS-safe sources get connectors - DONE: ADR 0004 - all three **no** (Internshala robots blanket-disallows all agents; Naukri no public API + unreachable in spike; Indeed publisher API closed to new publishers). No connectors built; user-driven paths (paste ingest, extension capture) remain the India routes
- [x] Poller capacity review at new scale: 6 h GitHub Action window, concurrency 5, per-source timeouts (#Tier1.5 M7) - budget jobs/hour before seeding more - DONE: list sweep measured 728 requests in 66.5s at concurrency 5 (p95 1.2s); full cycle with Greenhouse detail enrichment outlasts HTTP timeouts at 200 sources, so poll-due is now async (202 + GET /admin/poll-status, single-flight guard) - GH Action contract unchanged (curl -f accepts 202)
- [x] Daily re-verification evidence at scale: lastSeenAt/trust-decay/ghost-rate report stays truthful on the Quality Dashboard - DONE: getDashboardStats reworked from 2N per-source queries to two grouped aggregations, now carrying lastPolledAt/errorCount/isEnabled; dashboard surfaces disabled-by-breaker and poll health per source. Prod poll evidence itself remains gated on #13
- **Depends on:** #1 (done), #13 (scheduler home in production). **Feeds:** #6 digest, #14 capture matching.

---

# TIER 4 — POLISH

_Usability improvements. Worth doing, worth deferring._

---

## 12. UI Polish P1–P3 (8–12 h) - DONE (2026-12-30)

- [x] Kanban drag-and-drop (`@dnd-kit/core`) or redesign away from the drag metaphor - DONE: pointer drag already shipped on `@dnd-kit/core`; #12 adds keyboard parity (KeyboardSensor + local coordinate getter in `components/tracker/keyboard-coordinates.ts`, activator-ref wiring on the card handle) - no `@dnd-kit/sortable`/`accessibility` dependency needed for cross-column status moves. Verified in the Playwright smoke (Space pickup asserts aria-pressed, arrows move, drop lands in Applied).

**UI audit 2026-10-05 (measured in Chromium, `http://localhost`, widths 375 / 768 / 1440):**

- ✅ **C-1 responsive shell — fixed.** Before: at 375 px the fixed `w-64` sidebar took **68 %** of the viewport and left `<main>` **119 px** wide while its own content needed 298 px (tracker) / 239 px (dashboard); `min-width` on `<main>` was `auto`, and there was no way to hide the nav. Now the nav is an off-canvas drawer below `md` (toggle 36×36 px with `aria-label`/`aria-expanded`/`aria-controls`, backdrop, Escape closes and returns focus, navigation closes it, and the closed drawer is `inert` + `aria-hidden` so it cannot be tabbed into). Measured after: `<main>` **375 px**, `scrollWidth` 361 px, no overflow; 768 px and 1440 px unchanged (sidebar static, 256 px). Pinned by `apps/client/src/tests/layout-drawer.test.tsx` (8 cases).
- [x] **C-2 keyboard and screen-reader path — ✅ converted 2026-10-08 (every hand-rolled overlay replaced).** Measured: each tracker card rendered **two buttons with no accessible name**, sized **20×20 px** (under 24×24 and far under 44×44); the card detail overlay carried **no `role="dialog"` / `aria-modal`**, focus never left `<body>`, and **Escape did nothing**. There were **eleven** hand-rolled overlays: `CreateApplicationModal.tsx:107`, `ProfileUploadModal.tsx:111`, `ResumeUploadModal.tsx:79`, `SessionExpiredModal.tsx:70`, `TrackerPage.tsx:625`, and the `JobsPage.tsx` inline + bottom-of-file overlays. All now run through `components/ui/Modal.tsx` (Radix `@radix-ui/react-dialog`, the CTA-approved dependency) or, for the confirmation, `ConfirmDialog`’s AlertDialog — role / `aria-modal` / labelled name / focus trap / Escape / focus restore implemented once. **Verified in Chromium** against a throwaway local DB: tracker detail modal `role=dialog` + `aria-modal` + name = job title + focus inside; confirm dialog `role=alertdialog` + name + focus on Cancel with **44 px** actions; Escape dismisses the confirm without deleting; backdrop click dismisses the detail modal (the behaviour jsdom cannot assert). `SessionExpiredModal` stays a deliberate hard modal.
  - [x] **C-2 remainders resolved 2026-12-30 (#12):** keyboard drag-and-drop decision recorded above (core KeyboardSensor + local getter, no new dependency; `StatusMenu` remains an equivalent operable path). JobsPage split closed by measurement: 873 lines (from 2030) with TrackerWorkspace/GlobalSearchWorkspace/TrackerFilterBar/JobDetailPanel/JobsModals extracted - the remainder is an orchestration component composing those workspaces, so further extraction would fragment state ownership for no behavioral gain. Dialog-body visual debt remains an excluded follow-up.
  - Do **not** add a live region to the tracker — it already has one (`role="status"`).
- [x] Quick ATS preview button on ResumeTailorPage (score before full generation) - DONE: button under Generate reuses the existing `/resumes/quick-ats-check` endpoint, `buildQuickATSRequest`, and `QuickATSCheckModal` from JobsPage - scores without creating a resume version.
- [x] Job list filter/search bar (text + status + sort) - VERIFIED already shipped: `TrackerFilterBar` (search text, status, work type, sort) over `filterAndSortJobs`, pinned by `job-filters.test.ts` (text/status/work-type/sort cases). Closed by audit, no new UI.
- [x] Standardize loading states — skeletons for page load, spinners for API calls, progress for PDF generation - DONE 2026-12-30: shared `components/ui/Loading.tsx` (Spinner/SkeletonBlock/CardSkeleton/ListSkeleton/PageSkeleton/InlineLoading) applied to Dashboard/Analytics/Profile/Settings page loads, tracker job list, quality dashboard, and settings preference panels; tailor export buttons (PDF/DOCX/Google) all show spinner + busy label while pending. ProfileUploadModal's animated phase narrative is the documented exception.

---

## 22. Gamification - Daily Goals, Points, Badges, Seasons (16-22 h) - DONE (2026-12-30)

**Why (Rezifi parity):** Rezifi runs season points, badges, medals and daily goals. Nothing breaks without it - pure retention layer over the existing tracker, deliberately after the copilot work.

- [x] Daily goals (user-settable, gentle defaults) tied to real events only: tailored, applied, outcome recorded - never self-clickable counters - DONE: goals live in `GamificationProfile` (0-5/day, defaults 1 tailored + 1 applied), editable in Settings (`GamificationPreferences`); today's progress is counted from the ledger, not from any client state
- [x] Append-only points ledger with anti-farm caps (points are derived from verified Application/Resume events, recomputed server-side) - DONE: `PointsLedger` rows carry a unique `eventKey` per real event (`resume:<id>:tailored`, `application:<id>:applied`, `application:<id>:outcome:interview|offer`); hooks sit in resume generation, application create/status, and extension create, all via the failure-swallowing `awardEventSafe`. Duplicate events award once (unique index + pre-check); per-type daily caps (5/5/3/2) and a 200-point total daily cap mint nothing beyond the cap - all test-pinned in `gamification.test.ts` (13 tests)
- [x] Badges/medals rules + season rollover (scheduled job archives the season, resets counters, keeps ledger history) - DONE: 8 tiered rules (`BADGE_RULES` - first tailoring/application, 10-count, 7-day streak, interview, offer, 500 season points) evaluated on every award into `EarnedBadge` (unique per user+badge+season); seasons are UTC calendar quarters, and the daily 00:05 rollover job archives finished seasons into `SeasonArchive` via $setOnInsert upserts - idempotent, ledger untouched, counters always derived per-season
- [x] Dashboard surface: streak, points, next badge, today's goal; one-click opt-out disables the layer entirely - DONE: `GamificationPanel` on the dashboard (season/lifetime points, streak, today goal bars, next-badge progress, earned chips; hidden when opted out) backed by `GET /gamification/me` + `PUT /gamification/settings` (Zod + service-validated, 400-pinned); opt-out stops awards and zeroes the summary without backfill on re-enable
- **Done when (met):** farming paths test-pinned (duplicate award once, caps, opt-out), rollover idempotent, streak/badge/isolation tests green - 751 passed post-#22 (server 404/65, client 296/117, extension 51/6). **Depends on:** tracker/outcomes (built). **Feeds:** #6 digest weekly summary hook (totals exposed via the summary API; digest integration deferred)

---

# TIER 5 — SHIP

---

## 13. Production Deployment Verification (4-6 h)

**Pre-flight 2026-12-30** (`fix/deployment-config`): local production builds (server via the exact Render command; client Vite) and a production boot smoke (config validation, Mongo connect, scheduler, `/health` 200) passed; `vercel.json` legacy secret/rewrite removed in favour of the proven build-time `VITE_API_BASE_URL`. Platform verification (accounts, secrets in dashboards, prod smoke loop, poll dispatch) is still pending - checkboxes below stay unchecked until actually run on Vercel/Render/Atlas. Checklist: `docs/deployment.md`. Admin endpoints also smoke-verified locally 2026-12-30 (401 without/wrong key, seed 201, poll 200 with live Greenhouse fetch).

**Guided run (next step):** dashboard actions (accounts, env values, GitHub secrets) are done by the account owner; verification commands are run against the deployed URLs and recorded here. Secrets are set in dashboards only - never pasted into chat, docs, or logs; audit is behavioral (health/admin contract), not value inspection.

- [ ] **Accounts + platforms (owner dashboards):** Atlas cluster + database user -> Render Web Service from `render.yaml` (manual deploy, `autoDeploy: false`) -> Vercel project (root `apps/client`, `VITE_API_BASE_URL=https://<render-domain>/api/v1`) -> GitHub repo secrets `JOBTAILOR_API_BASE`, `SOURCE_POLL_ADMIN_KEY`. Order matters: Render first (its domain feeds Vercel), Vercel second, then set `CORS_ORIGIN`/`FRONTEND_URL` on Render to the Vercel domain and deploy manually again
- [ ] **Environment audit & secrets rotation:** every row of the required-env table in `docs/deployment.md` set in the Render dashboard - fresh >=32-char distinct JWT secrets, `SOURCE_POLL_ADMIN_KEY`, at least one AI provider key, complete SMTP set (login is blocked until verification), `REGISTRATION_MODE=allowlist|closed` on any public deploy
- [ ] **Prod smoke loop:** `GET /health` 200 -> registration gate behaves per mode -> register/verify/login -> AI JD parse -> tailor + PDF export (proves Chromium on Render) -> create application -> track to a non-saved status
- [ ] **Schedulers homed:** `poll-sources.yml` manually dispatched once against prod and observed succeeding (6-hour schedule thereafter); in-process digest/stale-cleanup schedulers confirmed in boot logs (Render free-tier sleep noted - the GH Actions poll is the reliable discovery path)
- [ ] **Extension real-DOM gate (shared with #14):** load `apps/extension/dist` unpacked and verify detection on a live Greenhouse/Lever/Ashby/Workday posting (owner manual step - fixtures do not prove real DOMs)

---

# TIER 6 — FUTURE TRACKS

_New product dimensions. Deliberately last — they consume the foundation above._

---

## 14. Extension Growth Path - Capture, Autofill Copilot, Queue (48-60 h)

**Expanded 2026-12-30 (Rezifi copilot parity):** #2 ships auto-track AFTER submit on 4 platforms. Rezifi's copilot works BEFORE submit on ~20 platforms: captures postings in-situ, opens Apply, fills page-after-page, attaches the tailored resume, queues jobs in background tabs - and stops before Submit. That is now this item. **Hard invariant, unchanged: the copilot never submits. A human clicks Submit.**

- [x] **Extension hardening (pre-requisite, done 2026-12-30):** heading-scoped detector markers (confirmation copy must live in a heading; URL/title signals unchanged; Lever's pre-submit form no longer counts as a marker) + per-tab pending-draft queue (`utils/pending-drafts.ts`: tab-keyed record, legacy single-draft migration, real badge counts, closed-tab pruning via tabs.query ids - no new manifest permission). Verified by fixture/unit tests only; the live real-DOM gate below remains open and user-owned.
- [x] **Gate first:** #2 manual real-DOM verification passes on Greenhouse/Lever/Ashby/Workday live postings (fixtures pin our assumptions, not their DOMs) - no platform broadening before this - RESEQUENCED 2026-12-30 by owner decision (code-first): built under fixture tests now; the live real-DOM pass is the first item of the deferred manual testing phase (ADR 0006)
- [x] **v2 - Capture (12 h):** LinkedIn Easy Apply, Indeed, Naukri + generic board capture into the existing idempotent upsert (`POST /applications/from-extension` widened for save-without-apply); detectors keep the URL + structural-marker anti-false-positive rule; side-panel vs popup decision spiked and recorded - DONE 2026-12-30: capture-only extraction for LinkedIn/Indeed/Naukri (Easy Apply automation deferred per ADR 0006), `intent: "saved"` widening back-compatible, side panel adopted (ADR 0006)
- [x] **v3 - Autofill core (20 h):** semantic field mapping (profile -> form), multi-step pages (waits, validation states, SPA route changes), filled fields highlighted for review, per-platform toggles, always-ask default retained from #2 - DONE 2026-12-30: label/name/autocomplete mapper (golden-tested; sensitive/no-data fields skipped+flagged, phone/location never invented), native-setter fills with input/change events, existing per-platform toggles + global copilot toggle in Options
- [x] **v3 - Copilot mechanics (16-20 h):** open Apply from the posting, click Next through steps until the review/submit step and STOP; background-tab queue (sequential processing, per-job status, failure isolation, cancel-all); audit-log every fill session - DONE 2026-12-30: Next-whitelist button classification (submit never clicked, fixture-pinned), background queue runner in the worker with per-job failure isolation + cancel, audit events via /extension/audit into EXTENSION_COPILOT_EVENT
- [x] **Auto-attach tailored resume (in copilot mechanics):** generate/fetch the job's tailored resume (#8 path), attach to file inputs across input variants, surface filename + preview at the stop step for the human's final check - DONE 2026-12-30: /extension/tailored-resume finds or generates (JD parse first if needed) and returns base64 PDF; content attaches via DataTransfer; filename surfaced in side panel + audit. Preview = filename/profile-truth (no page-side preview possible); human reviews the actual form before submitting
- [x] **AI answers to open-ended questions (4 h):** profile + parsedJD grounded, truth-bounded; answers sourced from #19 vault when available (vault built 2026-12-30 - `POST /answers/match` with scope precedence + provenance), provenance shown in popup - DONE 2026-12-30: /extension/ai-answer (vault hit -> provenance, else AI structured grounded answer, else template fallback; denylist questions refused 400), provenance shown in side panel, edits offered as learn-on-correction writes
- **Done when (code cut met):** synthetic multi-step fixture site fills to the stop step with a test asserting no Submit click ever fires; live sandbox posting per platform fill-to-stop is part of the deferred manual phase. **Depends on:** #19 (done, vault answers + provenance). **Feeds:** #15 (knows where the user applied — capture now also seeds Jobs pre-apply).

---

## 19. Learned Answers Vault - Q&A Memory (12-16 h)

**Why (Rezifi parity):** Rezifi learns recurring answers and reuses them when questions are reworded, scoping job-specific answers to that job. #14's AI answers generate fresh each time; the vault is the memory layer under them.

- [x] `AnswerVault` model: normalised question, answer, scope (`global|company|job` + scope id), source (`user-typed|correction|ai-suggested`), usage count, timestamps - DONE 2026-12-30 (unique per user+normalized question+scope; `profileUpdatedAt` snapshot for staleness)
- [x] Learn-on-correction only: when the user edits an autofilled/AI answer, offer "remember this" - never silently store; hard denylist for sensitive fields (gov IDs, bank, passport, salary DOB-class fields) - DONE for the explicit-write contract 2026-12-30: writes happen only via explicit create/update (Settings UI now; extension correction hook lands with #14 v3 - no autofill exists to correct yet); denylist enforced server-side on question AND answer, rejected entries never persisted (test-pinned) DOB exception added 2026-12-30 (owner decision): date-of-birth removed from the denylist — fillable via profile `dateOfBirth` and learnable like other non-sensitive answers; every other denylist class unchanged.
- [x] Semantic reuse: match reworded questions (embedding similarity behind the provider boundary, fuzzy fallback), threshold + tie-breaks pinned by golden tests; profile-field changes invalidate stale entries - DONE 2026-12-30 with the deterministic fuzzy matcher as the pinned connector (normalized tokens + synonym map + containment, threshold 0.55, golden tests; no embedding method exists on any current provider - embeddings can layer behind `questionSimilarity` later without API change); non-user-typed entries go stale when the Profile `updatedAt` moves past their snapshot and stop matching, user-typed entries stay valid, an explicit edit re-affirms
- [x] Settings UI: list/edit/delete/export/delete-all per answer; job-scoped beats company beats global - DONE 2026-12-30 (`AnswerVaultPreferences` in Settings; two-step inline confirm for delete-all; JSON export downloads the loaded list)
- **Done when (met for the vault/API/UI cut):** reworded-question golden set matches correctly, denylisted fields can never be stored, delete-all is verifiable in the DB. **Originally depended on #14 v3 core** - resequenced 2026-12-30 by owner decision (code-first): vault built standalone, extension correction hook + provenance-in-popup land with #14. **Feeds:** #14 copilot (provenance shown per answer).

---

## 23. Google Docs Import/Export (12-16 h)

**Why (Rezifi parity):** users keep masters in Google Docs. #17 preserves file design; #23 meets users where the document already lives. Shares the OAuth decision with #15's Gmail OAuth - spike once, decide once.

- [x] Spike (in estimate): Google Docs/Drive API scopes (minimal: drive.file + docs read/write on user-picked files), offline access, token storage/encryption server-side, revocation behaviour - DONE: ADR 0005 (2026-12-30) - `drive.file` (non-sensitive, Picker per-file) covers #23 import+export with no Docs API scopes; Gmail compose/readonly are restricted, send is sensitive; testing-mode publishing (7-day refresh-token expiry, weekly reconnect as a designed state) recommended over verification+CASA until #24; encrypted refresh-token storage + incremental scopes + `googleapis` decided. Owner accepted Option B 2026-12-30 on the #23 build go-ahead; live-test checklist in the ADR remains the manual verification step
- [x] Import: Doc -> structured profile via the existing resume-parse path (same Zod/truth rules as PDF upload) - DONE 2026-12-30: Picker-granted Doc exported as DOCX, text extracted via the #17 path, same `parseResumeText` -> `upsertProfileFromParsed`; exported DOCX also stored as the DOCX master (Cloudinary or data-URL fallback) so imported Docs feed design-preserving tailoring
- [x] Export: #17 tailored DOCX -> new Google Doc copy, share link stored on the Resume version; original user Doc never mutated - DONE 2026-12-30: `POST /google/export/:id` creates a NEW Doc via Drive conversion (no update path to any picked file exists in code), `googleDocId`/`googleDocUrl`/`googleExportedAt` stored server-side on the Resume version
- **Depends on:** #17. **Feeds:** #15 (shared OAuth infra).

---

## 24. Gated Items - Billing, Employer Marketplace, Android (ADR required, unscheduled)

**2026-12-30 decision:** these Rezifi features enter the programme ONLY as gated items. No estimation or scheduling until the named ADR is Accepted and `docs/requirements.md` gains the matching FR. Until then the "Deliberately NOT Doing" entries below remain in force for sprint planning.

- [ ] **ADR-B1 Billing / Unlimited:** provider choice, non-renewing packs (Rezifi's model) vs subscription, entitlement gates on AI-heavy actions (tailor, autofill, checker budget #20), refunds/dunning. Blocked by: ADR + #13 deploy + payments/legal basics.
- [ ] **ADR-B2 Employer Post-a-Job:** multi-tenancy impact is systemic (roles on every model, tenant isolation, moderation, trust) - this converts a single-user tool into a marketplace. Default position remains NO (#15 referrals serve this need personally).
- [ ] **ADR-B3 Android companion:** capture+tracker companion vs full app; responsive mobile web first (cheaper, no store automation policies); autofill automation on Android faces separate platform constraints.
- **Gate:** accepted ADR per item in `docs/adr/` + requirements amendment. Bulk auto-submit is NOT in #24 - it stays permanently out (see below).

---

## 15. JobPilot Agent — Track 2: Discover + Refer (20–30 h)

Two independent tracks exist: **Track 1 = Apply & Track** (built), **Track 2 = Discover + Refer** (this). For any job found in the search gateway the user can apply manually, ask the agent to find referrals, or both. Happpy Agent (Uplers) proves the demand — referrals are the highest-conversion channel, and our parsedJD already carries the matching data.

- [x] Connection pool model — `ReferralContact`; LinkedIn CSV import + manual contacts + past outreach history - DONE 2026-12-30: RFC-4180 CSV parser + LinkedIn connections header mapping, per-user dedupe by email/LinkedIn URL (re-import is a no-op), manual create/delete
- [x] LinkedIn profile import/review — doubles as fast onboarding and connection-pool seeding - DONE 2026-12-30 as manual create with pasted profile URL + CSV import (no LinkedIn scraping — ToS)
- [x] Referral finder — match connections to job company/role from parsedJD, rank by relevance (same team, shared background, prior success) - DONE 2026-12-30: deterministic explained scoring (exact company 50, title overlap 30, skill keywords 15, prior positive reply 10); zero-score contacts excluded
- [x] Outreach composer — profile + JD → personalized 2-sentence pitch, attach tailored resume PDF; user approves before send - DONE 2026-12-30: AI structured pitch with deterministic template fallback (cover-letter pattern), tailored PDF attached at send when a job resume exists, approve-before-send enforced server-side (state machine)
- [x] Gmail OAuth — draft + send + monitor replies (LinkedIn messaging stays manual, ToS risk) - DONE 2026-12-30: incremental gmail.compose+send+readonly on the #23 connection via `GET /google/connect?feature=gmail`, scope-gated transport with 409 GOOGLE_GMAIL_NOT_CONNECTED; testing-mode weekly reconnect inherited from ADR 0005
- [x] Conversation state machine — classify replies (positive/negative/question), auto-answer from profile, follow-up sequences - DONE 2026-12-30: Gmail thread polling appends + dedupes inbound, AI classification with keyword fallback, question replies store a profile-grounded draft answer sent only through the reviewed follow-up path, follow-up draft/send explicit
- [x] Referral tracking — `ReferralOutreach` + `OutreachThread`; status separate from Application, optionally linked; email open/click tracking on outreach - DONE 2026-12-30: public tokenized open-pixel/click-redirect beacons (counts + first/last timestamps); applicationId link field present on the model

**Depends on:** #1 live index (knows what jobs exist) and #2 extension (knows where the user already applied).

---

# Deliberately NOT Doing

Recorded so it reads as a decision, not an oversight. Matches the MVP scope call in `docs/project/status.md`.

- **Bulk auto-apply** (LazyApply / AIHawk / LoopCV) — ban risk, poor response rates, contradicts the tailored-fit philosophy; the #14 copilot fills forms and attaches the tailored resume but always stops before Submit for human review (Rezifi-aligned)
- **Mobile app / employer marketplace / billing** - gated under #24 (ADR required, unscheduled); until an ADR is Accepted they stay out of sprint planning. Responsive mobile web is not an app.
- **Team/enterprise features** - single-user by design unless ADR-B2 (#24) argues otherwise; no multi-tenancy work is scheduled.
- **Auto-deleting or hard-filtering "ghost" listings** (#16) — no ground truth for employer intent, so the verdict stays advisory: tag, demote, let the user override. Silently hiding a real job is a worse failure than showing a stale one

---

# What We're Already Ahead On

Worth stating plainly, from the competitor comparison:

| Capability                                                      | Position                                       |
| --------------------------------------------------------------- | ---------------------------------------------- |
| Outcome recording (callback / rejection / offer)                | ❌ rare among competitors — **we have it**     |
| JD paste → AI structured parse                                  | ❌ almost nobody does paste-parse — **unique** |
| Source trust scoring + link-health verification + auto-cleanup  | ❌ **unique to us**                            |
| Analytics depth (rates, resume-version performance, skill gaps) | **deeper than Teal/Huntr**                     |
| Interview mode (split-screen JD vs resume)                      | ❌ **unique**                                  |
| Multi-provider AI with fallback (OpenAI / Gemini / NVIDIA)      | ❌ most are single-provider — **unique**       |
| Self-hosted, open-source, full data ownership                   | Only AIHawk                                    |

---

# Execution Order

```
Sprint A:  0 (docs) + 1 (live index)            → 8–9 h    ← product becomes usable
Sprint B:  2 (extension auto-track)             → 15–20 h  ← tracker self-fills
Sprint C:  3 (ATS scoring)                      → 8–12 h   ← core promise strengthens
Sprint D:  4 (templates) + 5 (cover letter)     ✅ DONE 2026-12-30  → 10 h     ← visible output quality
Sprint E:  16 (ghost tagging ✅ shipped) + 7 (onboarding ✅ DONE 2026-12-30)  → 2–3 h   ← index quality before reach
Sprint F:  6 (digest) + 8 (tailoring depth)     → 10–14 h  ← proactive delivery
Sprint G:  9 (emulation) + 10 (analytics)       → 12–14 h  ← depth
Sprint H:  11 (tests) + 12 (polish)             → 12–18 h  ← quality
Sprint I:  13 (deployment)                      → 4–6 h    ← pre-flight DONE 2026-12-30; platform verification pending (accounts)
Later:     14 (extension v2/v3), 15 (JobPilot)  → 32–54 h  ← new tracks
```

## Dependency Map

```
1 (live index)  → nothing upstream; BLOCKS 6 (digest) and 15 (JobPilot)
2 (extension)   → independent; FEEDS 15 (knows where user applied)
3 (ATS)         → golden tests before formula changes
4 (templates)   → FEEDS 5 (cover letter export uses same engine)
5 (cover letter)→ reuses JD parse + tailoring (already built)
16 (ghost tag)  → needs 1 (done); PREREQ ingestion drift fix ✅ done; 16 itself ✅ shipped 2026-09-30;
                  reuses stale-cleanup job + search/feed ranking; GATES 6
6 (digest)      → BLOCKED BY 1; consumes 16 tags, honors userGhostVerdict
7 (onboarding)  → independent
8–12            → independent, parallelizable
13 (deploy)     → after features stabilize
14 (ext v2/v3)  → builds on 2
15 (JobPilot)   → depends on 1 + 2; should skip 16 high-risk listings
```

---

# Rezifi Programme - Execution Order (2026-12-30)

Sprints A-I above stand for the pre-existing items. The Rezifi programme slots around them; labels RZ-n avoid colliding with the older sprint letters.

```
RZ-1: 13 (deploy verify) + 20 (public checker MVP)        -> 14-20 h   <- public surface, needs live backend
RZ-2: 18 (review UX: accept/dismiss, fixes, projected)    -> 12-16 h   <- steering over existing generator
      (+ 8 tailoring depth rides along, 4-6 h)
RZ-3: 14 v2 capture (LinkedIn/Indeed/Naukri, after #2 gate)-> 12 h      <- intake parity
RZ-4: 14 v3 autofill core + AI answers                    -> 24 h      <- copilot earns its keep
RZ-5: 19 (learned vault) + 14 queue/auto-attach mechanics -> 28-36 h   <- memory + hands-free-to-review
RZ-6: 17 (DOCX preserve) + 23 (Google Docs)               -> 32-44 h   <- design-preserving tailoring
RZ-7: 21 (feed scale-up) + 6 (digest rides the bigger feed)-> 22-24 h  <- breadth
Later: 22 (gamification) -> 16-22 h; 15 (JobPilot) unchanged 20-30 h; 24 gated (ADR only, no hours booked)
```

**Totals:** new items #17-#23 = 98-128 h. #14 grows 12-24 h -> 48-60 h (+36 h copilot mechanics). Incremental programme total: **134-164 h**; counting #14 in full, **146-188 h**.

**Dependency additions:** #20 BLOCKED BY #13; #17 feeds #18/#23 and needs #8; #19 feeds #14 (vault answers with provenance), #14 BLOCKED BY the #2 real-DOM gate; #21 needs #1 (done) + #13 scheduler home; #22 independent (tracker built); #24 blocked by its own ADRs. Items #9/#10/#11/#12 stay parallelizable Tier 3/4 work, unchanged.
