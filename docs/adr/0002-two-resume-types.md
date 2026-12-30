# 0002 - Two resume types: master/profile vs job-specific tailored

Status: Accepted (built). Historical detail: `docs/archive/TWO_TYPE_RESUME_SYSTEM.md`.

## Context

Tailoring must customize per job without destroying the source of truth.
Users also quick-check ATS fit before any tailored resume exists, and
the tracker needs to know exactly which resume version was sent.

## Decision

- Master/profile resume: `isProfileResume: true`, no `jobId`, derived
  from the structured profile (or resume upload -> profile import).
  Never overwritten by tailoring.
- Job-specific resumes: `jobId` set, `versionLabel` per generation.
  Generated from profile + parsed JD; manual summary edits and rescore
  operate on these rows only.
- Quick ATS check resolution order: resume attached to the job, else
  profile resume, else error asking for one.
- Applications link the specific resume used (`resumeId` populated),
  so tracker/outcome analytics attribute results to the sent version.

## Consequences

Generation always reads profile + JD (never edits the master in place),
and "which resume did we send" is answerable per application. Cost:
clients must distinguish the types in queries/UI, and shared types must
keep `jobId` optional for profile resumes (known drift to watch -
`IResume.jobId` is typed required while the server model allows absent).
