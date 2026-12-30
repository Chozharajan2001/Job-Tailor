# JobTailor - Product Requirements (PRD)

Status source: [project/status.md](project/status.md) (what is built today).
Priorities: [project/roadmap.md](project/roadmap.md). This document states
what the product must do; it does not restate implementation detail
(see [design/system-design.md](design/system-design.md)).

## 1. Problem and user

Developers applying to many jobs lose track of versions, requirements, and
follow-ups. JobTailor is a personal, self-hosted workspace for one user who
applies at volume: parse a job description (JD), tailor a resume from a
master profile, check the ATS match, export a PDF, track the application
to an outcome, and learn from outcomes. Target user: a developer sending
10+ applications per week who wants data ownership, not a SaaS lock-in.

## 2. Core loop (must work end to end)

Create job -> parse JD -> generate tailored resume -> ATS score + gaps ->
export PDF -> create application -> track/follow up -> record outcome ->
analyze. Job discovery (Section 3) feeds the front of this loop.

## 3. Functional requirements

- FR1 Auth: register/login/logout, email verification + password reset,
  rotating refresh sessions with silent refresh, login lockout, audit log.
- FR2 Profile: structured master profile (skills, experience, projects,
  education, certifications, links); importable from an uploaded resume.
- FR3 Jobs: manual JD entry, URL/paste ingestion, AI JD parsing into a
  structured record (Zod-validated). Per-user jobs are distinct from the
  global discovery index (ADR 0001).
- FR4 Discovery: global job index with dedupe (L1 URL, L2 company+title,
  L3 text similarity), relevance ranking, saved searches, watches, alerts,
  personalized feed, source trust + verification, ghost/stale detection.
- FR5 Live discovery: scheduled connector polling (Greenhouse, Lever,
  Ashby, RemoteOK) behind an admin key; no LLM cost at poll time.
- FR6 Tailoring: generate a job-specific resume from profile + parsed JD
  (summary, bullets, skills), keeping the master profile resume separate
  and never overwritten (ADR 0002). Manual summary edit + re-score.
- FR7 ATS: /100 match score with matched/missing skills, graded keyword
  credit, IDF weighting, cached scoring, rescore endpoint, quick check.
- FR8 PDF: render tailored resume to PDF (Puppeteer), optional cloud upload.
- FR9 Tracker: application per job+resume, Kanban/status pipeline,
  reminders with completion, outcome recording (callback, rejection
  reason, offer), timeline events, resume version linked to the application.
- FR10 Analytics: callback/interview/offer rates from actual statuses,
  skill-gap report, outside-app outcome calibration.
- FR11 Interview mode: split JD + resume preparation view per application.
- FR12 Extension: Chrome MV3 auto-track - after a confirmed submission on
  Greenhouse/Lever/Ashby/Workday, one idempotent call creates Job +
  Application. User confirms in popup; key held only by background worker.
- FR13 API keys: per-user `jtk_...` keys (hashed, shown once, revocable)
  for the extension; managed via REST + Settings UI.
- FR14 Copilot (planned, roadmap #14/#19): user-present board capture (LinkedIn/Indeed/Naukri), multi-page form autofill, opens Apply and clicks Next to the review step, attaches the tailored resume, background-tab queue - and stops before Submit, always. Learned Q&A vault supplies answers under user consent.
- FR15 Tailoring parity (planned, #17/#18): design-preserving DOCX tailoring (user's file layout survives, master untouched), per-line accept/dismiss review, one-click fixes with projected score.
- FR16 Public ATS checker (planned, #20): anonymous /100 check with 24 h auto-deletion and hard abuse budgets; never an account or entitlement side door.
- FR17 Feed scale (planned, #21): larger public-API source registry incl. ToS-safe India boards, daily re-verification at scale.
- FR18 Gamification (planned, #22): daily goals, points ledger, badges/seasons, opt-out - retention layer over FR9 events only.

## 4. Non-functional requirements

- Security: per SECURITY.md (env secrets, gitleaks, SSRF guard, log
  redaction, registration gate). Public deploys must not run
  `REGISTRATION_MODE=open`.
- Cost control: AI via multi-provider fallback (OpenAI/Gemini/NVIDIA NIM);
  discovery polling spends no LLM tokens; ingestion cost at view time.
- Testability: hermetic suites (in-memory Mongo, stubbed AI) - see
  [testing.md](testing.md). Performance targets: CRUD < 200 ms, JD parse
  < 10 s, tailor < 15 s, PDF < 5 s (aspirational budgets, dev guide).
- Portability: `npm run dev` locally, Docker Compose, Vercel (client) +
  Render (server) configs checked in.

## 5. Out of scope (recorded decisions, not omissions)

- At-scale LinkedIn/Indeed scraping. (User-present capture inside the extension is in scope - FR14.)
- Mobile app, employer marketplace, team/enterprise: gated under roadmap #24 - no work until an ADR accepts the platform/business change. Responsive mobile web is not an app.
- Billing/subscriptions: gated under roadmap #24 (ADR required). Positioning stays self-hosted/open-source until then.
- Salary-negotiation or interview-prep generators (Interview Mode view
  itself is in scope, FR11).
- Bulk auto-submit stays permanently out (human submits - see above). Employer posting exists only as gated #24-B2; source registration remains ingestion, not a marketplace.

## 6. Success measure

Advanced MVP (~91% per status.md, dated baseline - re-verify before
quoting): full loop FR2-FR10 operational end to end; discovery index no
longer empty on first run (FR5); remaining gaps ranked in roadmap.md.
