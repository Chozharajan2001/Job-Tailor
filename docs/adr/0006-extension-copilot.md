# 0006 - Extension Copilot Surfaces and Invariants

Status: Accepted 2026-12-30 (implemented in #14 on `feat/extension-copilot`).

## Context

The extension began as auto-track: detect a submitted application on
four ATS platforms and offer to add it to the tracker. #14 grows it
into a copilot that captures postings before applying, fills forms
page-after-page, attaches the tailored resume, queues jobs in
background tabs, and answers open-ended questions from the learned
answers vault (#19) or the AI grounded in profile + JD.

Two surface decisions were open (side panel vs popup; how much
automation on job-board domains), plus the standing invariants from
AGENTS.md: only the background worker holds the API key and network,
page data is rendered with textContent only, detectors require URL +
structural markers, and page JS is never executed.

## Decision

1. **Side panel for copilot surfaces; popup stays for auto-track.**
   The popup (340px, transient) cannot hold queue status, filled-
   field review, or answer provenance, and it closes on blur. The
   side panel persists beside the application tab. Permissions grow
   minimally: `storage` + `sidePanel` + `activeTab` (user-gesture
   scoped tab access for "add current tab"; no broad `tabs`).
2. **Never submit.** The filler whitelists Next/Continue buttons by
   type and label; submit-classified controls are never clicked. The
   copilot stops at the review step and leaves the tab open for the
   human. A unit test pins the classification against a fixture page
   whose submit button must never fire.
3. **Boards are capture-only in this pass.** LinkedIn/Indeed/Naukri
   get read-only posting extraction (user-invoked from the side
   panel, saved with `intent: "saved"`). No Easy Apply automation:
   ToS risk and DOM fragility make it a later, separately-verified
   decision. Autofill runs on the four ATS platforms plus any form
   the user opens the panel on.
4. **Background-only network.** Content scripts fill/click/attach
   locally and message the worker; the worker alone calls the
   API-key copilot endpoints (profile flattening, vault match,
   AI answer, tailored-resume PDF, learn writes, audit events).
   The queue runner lives in the worker (storage-backed state).
5. **Nothing sensitive is filled or learned.** Filler classification
   skips denylist-class fields (gov IDs, bank, passport,
   salary) and no-data fields (phone/location are not stored in the
   profile — flagged, never invented). Learn-on-correction writes go
   through the vault's server-side denylist. AI answers refuse
   denylist-class questions outright.
   Amended 2026-12-30 (owner decision, same day as acceptance): date of
   birth is exempt from the denylist — fillable from the profile's
   optional `dateOfBirth` and learnable like other non-sensitive
   answers. All other denylist classes remain hard-blocked.
6. **Verification sequencing.** Per the owner's code-first decision
   (2026-12-30), #14 ships with fixture/hermetic tests; the live
   real-DOM pass per platform is deferred to the manual testing
   phase, where selector/classification fixes land as follow-ups.

## Alternatives considered

- **Popup-only copilot**: rejected - transient, narrow, cannot show
  queue progress or provenance while the user inspects the form.
- **In-page overlay UI**: rejected - injected DOM collides with ATS
  page CSS/JS, harder to test, and renders page data in the page
  context (XSS surface AGENTS.md forbids).
- **LinkedIn Easy Apply automation now**: rejected for this pass -
  modal multi-step DOMs plus LinkedIn ToS; capture-only keeps the
  intake value without the ban/fragility risk.

## Consequences

- Manifest permissions grow from `["storage"]` to
  `["storage", "sidePanel", "activeTab"]`; host permissions stay
  API-origins only. The manifest test pins the new minimal set.
- Capture-without-apply needs the `intent` field on the extension
  draft (default `applied`, back-compatible with shipped auto-track).
- The manual phase owes: per-platform live fill-to-stop verification
  (Greenhouse/Lever/Ashby/Workday), board capture selector checks,
  and queue behavior on real multi-step forms. Fixture tests pin the
  logic, not the live DOMs.
