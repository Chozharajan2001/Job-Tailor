# AGENTS.md - AI Coding Rules for JobTailor

Single source of truth for AI agents working in this repo. Human contributors:
see [CONTRIBUTING.md](CONTRIBUTING.md). If this file conflicts with CI config,
CI wins - fix this file in the same change.

## Read first

1. `docs/project/status.md` - what is built, verified baseline, honest gaps.
2. `docs/project/roadmap.md` - prioritized work. Do not invent new priorities.
3. `docs/design/system-design.md` - canonical backend/design description.
4. This file, then the nearest `eslint.config.js` / `vitest.config.ts`.

## AISDLC workflow - where every change lives

Requirements (`docs/requirements.md`) -> Design (`docs/design/`, decisions in
`docs/adr/`) -> Build (`apps/`, `packages/`) -> Test (`docs/testing.md`) ->
Review (PR template gates below) -> Deploy (`docs/deployment.md`) ->
Maintain (`docs/project/status.md` + `roadmap.md` updated in the same change
whenever behavior or status changes).

Docs are minimal by design: only the living docs above are maintained.
Superseded material goes to `docs/archive/` (see its README). Never add new
Markdown files to the repo root; `README.md` is the only root doc.

## Repo map

- `apps/client` - React 19 + Vite + Tailwind v4 + Zustand + TanStack Query.
- `apps/server` - Express 5 + Mongoose + Zod + Pino + Puppeteer (entry `src/app.ts`).
- `apps/extension` - Chrome MV3, esbuild IIFE bundles.
- `packages/shared-types` - TS contracts shared by client and server.
- `scripts/seed-sources.mjs`, `data/seed-companies.json` - live-discovery bootstrap.

## Non-negotiable rules

- Secrets: never read aloud, commit, or log `.env` values. `.env*` stays
  gitignored (only `.env.example` is tracked). Gitleaks runs in CI and pre-push.
- Validation: Zod-validate every HTTP input and every LLM JSON response.
  LLM output is untrusted until schema-parsed.
- AI providers: go through `services/ai-provider/provider-manager.ts`
  (OpenAI / Gemini / NVIDIA NIM adapters + fallback). Never call a vendor
  SDK ad hoc from a service. Provider keys come from env only.
- Shared types: if a contract changes, update `packages/shared-types` and
  BOTH consumers in the same commit. Watch for drift (e.g. `IResume.jobId`).
- Tests are hermetic: `mongodb-memory-server`, AI stubbed at the provider
  boundary. Suites must pass identically with no real API keys. No live
  network, real credentials, or wall-clock dependence in tests.
- Logging: Pino only, never `console.log` in production code. Never log
  tokens, API keys, admin keys, or passwords (redaction exists - keep it).
- Auth: access token memory-only, refresh token rotating HttpOnly cookie.
  Never persist tokens to localStorage. Password change/reset must keep
  revoking all API keys.
- API keys (`jtk_...`): SHA-256 hashed at rest, shown once, revocable.
- URL fetching: anything user- or connector-supplied goes through
  `url-guard.ts` (SSRF + DNS pinning). No raw `fetch(userUrl)`.
- TypeScript strict. No `any` - use `unknown` + narrowing. Explicit return
  types on public functions. Interfaces for shapes, `type` for unions.
- Extension: only the background worker holds the API key and network.
  Render page data with `textContent` only, never `innerHTML`. Detectors
  require URL/content match AND a structural marker (anti-false-positive).
  Never execute page JS.

## Style and structure

- Naming: components/files PascalCase, utils/hooks camelCase, constants
  UPPER_SNAKE, DB collections singular PascalCase, routes kebab-case.
- Size budget (ESLint warn, baselined files excepted): components <= 200
  lines, pages <= 300, services/controllers <= 300. Do not grow baselined
  monoliths (`ProfilePage.tsx`, `JobsPage.tsx`) - extract a single-purpose
  helper + its own test instead, following `apps/client/src/pages/jobs/*`.
  If you shrink a baselined file under its limit, remove its override.
- Two domain splits are load-bearing (see `docs/adr/`): per-user `Job` vs
  global `CanonicalJob`; master/profile resume vs job-specific resumes.
  Do not collapse them.

## Gates before push (CI enforces the same order)

```bash
npm run typecheck   # turbo: shared-types, server, client, extension
npm run lint        # 0 errors; warnings visible, fix yours
npm test            # all workspaces
npm run test:coverage --workspace=job-tailor-server  # floors 55/50/59/55
```

On this machine use `--force --concurrency=1`: turbo otherwise replays
cached output, and full fan-out can OOM (exit 134 is infra, not a failure).

## Commits

Conventional Commits, enforced by commitlint + Husky:
`feat|fix|docs|refactor|style|test|chore(scope): summary` (body <= 100 cols).
**Branching is mandatory (2026-12-30):** never commit directly to `master`
(the repo's mainline; Vercel/Render deploy from it). Every change starts on
a branch `feat/<slug> | fix/<slug> | docs/<slug> | chore/<slug> |
refactor/<slug>` cut from latest `master`, is completed and gated there
(typecheck + lint + tests green, tree clean), and only then merges back
into `master` (`git merge --no-ff`, verify on master, delete the branch).
No merge of a half-finished branch - "completely fine" means gates green.

## Docs discipline

Update `docs/project/status.md` / `roadmap.md` when status changes. Archive
stale docs to `docs/archive/` with `git mv` (history preserved); never
silently delete tracked history. New decisions of record become ADRs.
