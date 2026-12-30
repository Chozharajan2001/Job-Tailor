# 0001 - Two job universes: per-user Job vs global CanonicalJob

Status: Accepted (built). Detail: `docs/design/system-design.md`,
`docs/design/advanced-job-search-engine.md`.

## Context

Discovery needs one shared, deduplicated index of jobs from public
sources (connectors, ingestion, trust scores, verification, ghost
risk). Tracking needs private, per-user records (my parsed JD, my
attached resume, my application state). One model cannot serve both:
index rows are shared and must survive user deletion; tracker rows are
user-scoped and cascade with the user/job.

## Decision

- `CanonicalJob` (global): discovery index - `dedupeKey`,
  `verificationState`, trust/source fields, `ghostRisk`. Written by
  ingestion and the source poller; read by search/feed/watches/alerts.
- `Job` (per-user): tracker job - `parsedJD`, `attachedResumeId`,
  user ownership. Created manually, from a canonical job, or by the
  extension upsert (exact link -> company+title within 60 days -> create;
  `(userId, jobId)` unique index makes replays idempotent).
- Promotion canonical -> user `Job` happens on engagement (parse with
  AI, save, apply), never at poll time - poll-time LLM parsing would
  burn tokens on jobs nobody views.

## Consequences

Two schemas and a promotion path to maintain, and search code must
always state which universe it reads. In exchange discovery stays
shared/cleanable (trust decay, stale sweep, ghost demotion) while
tracker data stays private and cascade-safe (job delete cascades to
applications + job-specific resumes).
