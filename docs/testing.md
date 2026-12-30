# Testing Strategy

## Principle: hermetic suites

Every server test uses `mongodb-memory-server`; AI providers are stubbed at
the provider boundary. The full suite must pass identically with or without
real API keys in `apps/server/.env`. No live network, real credentials, or
shared external state in tests. Golden fixtures pin scoring behavior
(`apps/server/src/tests/fixtures/` - ATS scores, ghost-job cases).

## Layers

| Layer       | Tool                                       | Covers                                                         |
| ----------- | ------------------------------------------ | -------------------------------------------------------------- |
| Unit        | Vitest (+ React Testing Library on client) | utils, scorers, components, hooks                              |
| Integration | Vitest + Supertest + mongodb-memory-server | HTTP routes, workflows, auth, search engine                    |
| Extension   | Vitest, synthetic DOM fixtures             | detectors, extractors, platform registry, injection resistance |
| E2E         | Playwright (planned, not adopted)          | login -> job -> tailor critical flow                           |

## Run it

```bash
npm test                                             # all workspaces (turbo)
npm run test --workspace=job-tailor-server           # server only
npm run test:coverage --workspace=job-tailor-server  # CI coverage gate
```

Machine note: add `--force --concurrency=1` - turbo otherwise replays
cached results (proves nothing), and full fan-out can OOM on small
machines (exit 134 = infra, not a code failure).

## CI gates (`.github/workflows/ci.yml`, order matters)

gitleaks -> typecheck -> lint -> build -> tests -> server coverage floor
55 statements / 50 branches / 59 functions / 55 lines. A red gate blocks
the change; do not lower floors to merge - fix or explicitly re-baseline
in the same PR with rationale in `docs/project/status.md`.

## Rules for new tests

- New behavior ships with tests; bug fixes ship with a failing-first
  regression test where feasible.
- Test at the boundary you own: stub AI at `provider-manager`, DB via
  the test-db helper, DOM via fixtures - never monkey-patch internals.
- Client page helpers follow the extraction pattern: one helper, one test
  file under `apps/client/src/tests/`.
- Recorded baselines live in `docs/project/status.md`; re-run `npm test`
  and update them there instead of quoting stale counts elsewhere.
