# Deployment

Local setup: [../README.md](../README.md). Env var reference:
`.env.example` (server) and `apps/client/.env.example`. Never commit
real values - see [../SECURITY.md](../SECURITY.md).

## Required production env (server)

| Variable                                                   | Notes                                                                                   |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `MONGODB_URI`                                              | Atlas (free tier fine) or self-hosted                                                   |
| `JWT_SECRET`, `JWT_REFRESH_SECRET`                         | >= 32 chars each, distinct; generate with `openssl rand -base64 32`                     |
| `REGISTRATION_MODE`                                        | `allowlist` or `closed` on any public deploy - never leave `open`                       |
| `OPENAI_API_KEY` / `GEMINI_API_KEY` / `NVIDIA_NIM_API_KEY` | at least one for AI features; `PREFERRED_AI_PROVIDER` picks primary, manager falls back |
| `SOURCE_POLL_ADMIN_KEY`                                    | >= 32 chars; enables `/api/v1/admin/*`, unset = 503                                     |
| `CLOUDINARY_*`                                             | optional (PDF storage can stay local)                                                   |
| `LOG_LEVEL`                                                | optional Pino level                                                                     |

## Local / Docker

```bash
docker-compose up --build   # MongoDB :27017, server :5000, client :5173
```

Server image: `apps/server/Dockerfile` (Chromium included for Puppeteer
PDF). Manual build: `docker build -f apps/server/Dockerfile .`

## Frontend (Vercel)

Import repo, root = `apps/client` per `apps/client/vercel.json`.
Set `VITE_API_BASE_URL=https://<your-api>/api/v1`. Deploys from `master`.

## Backend (Render)

`render.yaml` is the service blueprint (free plan, `autoDeploy: false` -
deploy manually after setting env in the dashboard). Database on Atlas.

## Scheduled discovery

`.github/workflows/poll-sources.yml` calls `POST /api/v1/admin/poll-due-sources`
every 6 hours once the backend is deployed (server must have
`SOURCE_POLL_ADMIN_KEY` set; workflow supplies it from repo secrets).
One-off bootstrap: `node scripts/seed-sources.mjs` after
`POST /api/v1/admin/seed-sources`, or either admin endpoint via curl.

## Post-deploy checklist

1. `GET /health` returns OK; client loads and login works.
2. Registration mode verified (closed/allowlist) before sharing the URL.
3. One AI parse + one PDF export smoke-tested (keys + Chromium working).
4. Extension: load `apps/extension/dist` unpacked and verify on a live
   Greenhouse/Lever/Ashby/Workday posting (open manual step - fixtures
   do not prove real DOMs).

Honest status: production deployment is **unverified** (see
`docs/project/status.md`). Treat first deploy as bringing-up, not rollout.
