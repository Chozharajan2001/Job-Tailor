# JobTailor

**Smart resume and job application tracker for developers who apply to 10+ jobs/day**

![Status: Advanced MVP](https://img.shields.io/badge/status-Advanced%20MVP-blue)
![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178c6)
![React](https://img.shields.io/badge/React-19-61dafb)
![Node.js](https://img.shields.io/badge/Node.js-22-339933)
![MongoDB](https://img.shields.io/badge/MongoDB-8.0-47a248)

## What Is JobTailor?

JobTailor is a personal job application workspace. Paste a job description, parse its requirements, generate a tailored resume from a master profile, score the ATS match, and track the application.

The repo is an **advanced MVP**: the full apply-and-track loop, job search engine, profile management, session handling, PDF export, and analytics run end to end. It is not yet product-hardened - see [docs/project/roadmap.md](docs/project/roadmap.md) for the prioritized gap list and [docs/project/status.md](docs/project/status.md) for what is built.

## Working Loop

```text
Create job -> Parse JD -> Generate tailored resume -> View ATS score and gaps
-> Export PDF -> Create application -> Track follow-up -> Record outcome -> Analyze performance
```

The job search engine (URL/paste ingestion, dedup, ranking, saved searches, alerts, watches, curated feed, source-trust verification, live connector polling) sits in front of this loop and feeds it.

## Tech Stack

| Layer             | Technology                                                                                                 |
| ----------------- | ---------------------------------------------------------------------------------------------------------- |
| Frontend          | React 19 + Vite + TypeScript, TailwindCSS + Lucide, Zustand + TanStack Query                               |
| Backend           | Node.js + Express + TypeScript, MongoDB + Mongoose                                                         |
| Auth              | JWT (memory access token, rotating HttpOnly refresh cookie) + bcryptjs                                     |
| LLM               | Multi-provider (OpenAI / Gemini / NVIDIA NIM) with fallback provider manager; all output Zod-validated     |
| PDF               | Puppeteer service (`POST /resumes/:id/pdf`), optional Cloudinary upload                                    |
| Browser extension | Chrome MV3 (TypeScript + esbuild) - auto-tracks confirmed applications from Greenhouse/Lever/Ashby/Workday |
| Monorepo          | Turborepo + npm workspaces                                                                                 |

Note: shadcn/ui is not installed; Radix primitives are used directly.

## Quick Start

### Prerequisites

- Node.js >= 18 (22+ recommended), npm >= 9
- MongoDB (Atlas free tier or local)
- At least one AI provider key for AI features (app runs without, with parsing/tailoring/scoring disabled)

### Setup

```bash
npm install
cp .env.example apps/server/.env        # fill Mongo, JWT secrets (>=32 chars, distinct), AI key(s)
cp apps/client/.env.example apps/client/.env.client
npm run dev
```

Full env table (incl. `REGISTRATION_MODE`, `SOURCE_POLL_ADMIN_KEY`): [docs/deployment.md](docs/deployment.md). Docker Compose alternative: `docker-compose up --build`.

Development URLs: frontend http://localhost:5173 - API http://localhost:5000 - health http://localhost:5000/health

### First run

Register -> **Profile** (skills, experience, projects) -> **Jobs** (add job, paste JD, Parse with AI) -> **Resume Tailor** (generate, check ATS score) -> **Tracker** (pipeline, reminders, outcomes) -> **Interview Mode** (split JD + resume).

### Commands

```bash
npm run dev        # turbo: client + server (+ extension watch outside turbo)
npm run build
npm run lint
npm run typecheck
npm test           # hermetic suites; see docs/testing.md
npm run test:coverage --workspace=job-tailor-server   # CI floors 55/50/59/55
```

Last measured baseline (2026-12-30, details in docs/project/status.md): 567 tests passed (client 255 across 106 files, server 277 across 42 files, extension 35 across 4 files); typecheck/lint green at commit hooks the same day; server coverage floor last measured 2026-10-05 (above 55/50/59/55), not re-measured since. Re-run `npm test` to re-measure - counts in docs go stale.

Troubleshooting: Mongo refused -> check `MONGODB_URI`; JWT errors after restart -> keep secrets stable; JD parse 502 -> AI key/credits; PDF fails -> Chromium (bundled in Docker image); port busy -> set `PORT` in server env.

## Project Structure

```text
job-tailor/
  apps/
    client/          React frontend (14 pages)
    server/          Express backend (models, routes, services, source connectors)
    extension/       Chrome MV3 auto-track extension
  packages/shared-types/   Shared TS contracts (client <-> server)
  data/ + scripts/   Seed companies + seed-sources bootstrap
  docs/              AISDLC docs - map in docs/README.md, history in docs/archive/
  AGENTS.md          AI coding rules  |  CONTRIBUTING.md  |  SECURITY.md
```

## Documentation

Start at [docs/README.md](docs/README.md) - it maps every SDLC phase to its one living doc (requirements, design, ADRs, testing, deployment, project status/roadmap). Contributing rules: [CONTRIBUTING.md](CONTRIBUTING.md); AI agents: [AGENTS.md](AGENTS.md).

## License

MIT
