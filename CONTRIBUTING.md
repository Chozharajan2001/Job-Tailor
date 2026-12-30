# Contributing to JobTailor

Human contributor guide. AI agents: [AGENTS.md](AGENTS.md) is binding.
Setup lives in [README.md](README.md); required env vars in
[docs/deployment.md](docs/deployment.md). Docs map: [docs/README.md](docs/README.md).

## Workflow

Single-branch repo: work lands on `master` via Conventional Commits, gated
by CI (gitleaks -> typecheck -> lint -> build -> test -> server coverage).
If multiple contributors start, adopt `develop` + `feature/*|fix/*|chore/*`
branches - CI already triggers on PRs, no workflow change needed.

```bash
feat: add JD parsing endpoint           # types: feat fix docs refactor
style: format with prettier             # test chore perf ci build revert
```

## Before you push

- [ ] `npm run typecheck` and `npm run lint` pass (0 errors)
- [ ] `npm test` passes; new behavior has tests (hermetic: in-memory Mongo,
      AI stubbed - see docs/testing.md)
- [ ] No secrets, no `console.log` (Pino logger), no `.env` changes committed
- [ ] Contract changed? `packages/shared-types` + both consumers updated
- [ ] Status changed? `docs/project/status.md` / `roadmap.md` updated

## Code conventions

- TypeScript strict: interfaces for shapes, `type` for unions, no `any`
  (use `unknown` + narrowing), explicit returns on public functions.
- Naming: PascalCase components/files, camelCase utils/hooks/functions,
  UPPER_SNAKE constants, singular PascalCase collections, kebab-case routes.
- Component order: imports -> types -> constants -> hooks/state -> handlers
  -> derived values -> effects -> render -> default export.
- Size budget (ESLint warn): components <= 200 lines, pages/services/
  controllers <= 300. Extract helpers + tests instead of growing large
  files (`JobsPage`, `ProfilePage` are baselined - shrink and de-baseline).
- All HTTP input and LLM JSON validated with Zod. AI calls only via
  `provider-manager.ts` fallback adapters. Log with Pino, never console.
- Client UI is Tailwind + Lucide (shadcn/ui is not installed; Radix
  primitives are used directly, e.g. the shared Modal).

## Security

Report vulnerabilities per [SECURITY.md](SECURITY.md) - never in public
issues. Never commit `.env*` (only `.env.example` is tracked).

## Pull requests

Use the PR template. Small, single-purpose PRs; link the roadmap item
(`docs/project/roadmap.md`) or issue; screenshots for UI changes.
