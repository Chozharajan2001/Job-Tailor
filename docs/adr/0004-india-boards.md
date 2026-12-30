# 0004 - India job boards: no connectors (ToS/API verdicts)

Status: Accepted 2026-12-30 (#21 spike). No connectors built.

## Context

#21 expands the job index toward 200+ sources, all on public board
APIs (Greenhouse/Lever/Ashby/RemoteOK - unauthenticated list
endpoints designed for syndication). India boards (Naukri, Indeed
India, Internshala) were spiked per the roadmap: a connector ships
only for a genuinely public, ToS-safe API.

## Evidence (2026-12-30)

- **Internshala** - `robots.txt` is a blanket
  `User-Agent: * Disallow: /*` : automated fetching is prohibited
  for all agents. No public jobs API is published. **Verdict: no.**
- **Naukri** - no public jobs API; the site timed out from the spike
  environment and its terms prohibit automated collection/copying of
  listings. **Verdict: no.**
- **Indeed (incl. India)** - `robots.txt` is permissive for browsing,
  but that is not an API licence: Indeed's publisher API programme
  stopped accepting new publishers (existing partners only), and no
  public keyless/partner-light jobs endpoint exists to build on.
  **Verdict: no.**

## Decision

No India-board connectors in #21 (or until an official API/licence
appears - revisit then, with the same spike discipline). India
listings still enter JobTailor through user-driven paths that do not
require us to crawl: paste-a-JD ingest, the browser extension
capture (#14, where the user's own browsing is the access path), and
manual application tracking.

## Consequences

280+ of the 200 seeded sources come from the four public board APIs;
the index stays ToS-clean by construction (every source is an
endpoint the board operator publishes for syndication). If an Indian
board launches a public API later, adding it is one connector file +
seed rows following the existing SourceConnector contract.
