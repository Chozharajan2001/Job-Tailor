# Deployment

Local setup: [../README.md](../README.md). Env var reference:
`.env.example` (server) and `apps/client/.env.example`. Never commit
real values - see [../SECURITY.md](../SECURITY.md).

## Required production env (server)

| Variable                                                         | Notes                                                                                                                                                                        |
| ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `MONGODB_URI`                                                    | Atlas (free tier fine) or self-hosted                                                                                                                                        |
| `JWT_SECRET`, `JWT_REFRESH_SECRET`                               | >= 32 chars each, distinct; generate with `openssl rand -base64 32`                                                                                                          |
| `REGISTRATION_MODE`                                              | `allowlist` or `closed` on any public deploy - never leave `open`                                                                                                            |
| `OPENAI_API_KEY` / `GEMINI_API_KEY` / `NVIDIA_NIM_API_KEY`       | at least one for AI features; `PREFERRED_AI_PROVIDER` picks primary, manager falls back                                                                                      |
| `SOURCE_POLL_ADMIN_KEY`                                          | >= 32 chars; enables `/api/v1/admin/*`, unset = 503                                                                                                                          |
| `CLOUDINARY_*`                                                   | optional (PDF storage can stay local)                                                                                                                                        |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM` | Required for registration: login is blocked until email verification, and verification/reset mail goes through SMTP. Without these, new users can register but never sign in |
| `CORS_ORIGIN`                                                    | Comma-separated deployed client origin(s), e.g. `https://<your-vercel-domain>` (defaults to localhost:5173)                                                                  |
| `FRONTEND_URL`                                                   | Deployed client origin used in verification/reset email links                                                                                                                |
| `PUBLIC_API_URL`                                                 | Optional but recommended when API and client are on different origins: base used for absolute unsubscribe links in digest emails (falls back to `FRONTEND_URL`)              |
| `LOG_LEVEL`                                                      | optional Pino level                                                                                                                                                          |

## Local / Docker

```bash
docker-compose up --build   # MongoDB :27017, server :5000, client :5173
```

Server image: `apps/server/Dockerfile` (Chromium included for Puppeteer
PDF). Manual build: `docker build -f apps/server/Dockerfile .`

## Frontend (Vercel)

Import repo, root = `apps/client` per `apps/client/vercel.json`.
Set `VITE_API_BASE_URL=https://<your-api>/api/v1` (build-time variable - the client inlines it at build; changing the backend URL requires a redeploy).
There is intentionally **no** `/api` rewrite in `vercel.json`: the previous
config referenced a legacy `@jobtailor-api-url` secret and an `$API_BASE_URL`
rewrite destination, neither verifiable from here. The build-time env var path
was verified locally 2026-12-30 (sentinel URL inlined into the bundle, no
`localhost` leakage - note a local `apps/client/.env` DOES leak into local
production builds, but it is gitignored and absent from fresh Vercel clones).
Deploys from `master`.

## Backend (Render)

`render.yaml` is the service blueprint (free plan, `autoDeploy: false` -
deploy manually after setting env in the dashboard). Database on Atlas.

## Scheduled discovery

`.github/workflows/poll-sources.yml` calls `POST /api/v1/admin/poll-due-sources`
every 6 hours once the backend is deployed (server must have
`SOURCE_POLL_ADMIN_KEY` set; workflow supplies it from repo secrets).
One-off bootstrap: `node scripts/seed-sources.mjs` after
`POST /api/v1/admin/seed-sources`, or either admin endpoint via curl.

## Pre-flight verification (2026-12-30, local)

Run on `fix/deployment-config` before any platform accounts were involved:

- **Server build (exact Render command sequence):** `cd apps/server && npm install && npm run build` -> `tsc` clean, `dist/app.js` produced.
- **Production boot smoke:** `node dist/app.js` with production env (64-char JWT secrets, `REGISTRATION_MODE=allowlist`, 48-char admin key, dummy AI key) against an in-memory MongoDB: config validation passed, Mongo connected, stale-cleanup cron registered, `GET /health` returned 200.
- **Client build:** `npm run build` (tsc + Vite) clean; with `VITE_API_BASE_URL` set to a sentinel URL the bundle contains it and no `localhost:5000` (that string only enters builds from a developer's local `apps/client/.env`, which fresh clones do not have).
- **Admin poll endpoints:** production boot + `POST /api/v1/admin/poll-due-sources` without a key -> 401; seed with wrong key -> 401; seed with correct key -> 201 (1 created); poll with correct key -> 200 summary (due 1, polled 1; live Greenhouse fetch attempted, HTTP 404 for the fake smoke company - proves outbound connector path).
- **Not verified locally:** Docker image build (Docker unavailable on the dev machine - the Dockerfile path remains untested), and all platform-side behaviour (Render build/runtime caching of Puppeteer Chromium on the 1GB disk, Vercel env handling, Atlas network access).

## Platform setup checklist (accounts required)

1. Atlas: create cluster + database user; allowlist Render egress (0.0.0.0/0 on free tier is the pragmatic default - rely on credentials).
2. Render: create Web Service from `render.yaml` (manual deploy, `autoDeploy: false`); set every required env var from the table above in the dashboard - especially fresh JWT secrets, `REGISTRATION_MODE=allowlist`, `SOURCE_POLL_ADMIN_KEY`, SMTP, `CORS_ORIGIN`/`FRONTEND_URL` = the Vercel domain.
3. Vercel: import repo (`apps/client`), set `VITE_API_BASE_URL=https://<render-domain>/api/v1`, deploy.
4. GitHub repo secrets: `JOBTAILOR_API_BASE=https://<render-domain>` (no trailing slash), `SOURCE_POLL_ADMIN_KEY` (same value as the server's).
5. Run the smoke loop in the checklist below, then dispatch the poll workflow manually once.

## Post-deploy checklist

1. `GET /health` returns OK; client loads and login works.
2. Registration mode verified (closed/allowlist) before sharing the URL.
3. One AI parse + one PDF export smoke-tested (keys + Chromium working).
4. Extension: load `apps/extension/dist` unpacked and verify on a live
   Greenhouse/Lever/Ashby/Workday posting (open manual step - fixtures
   do not prove real DOMs).

Honest status: production deployment is **unverified** (see
`docs/project/status.md`). Treat first deploy as bringing-up, not rollout.
