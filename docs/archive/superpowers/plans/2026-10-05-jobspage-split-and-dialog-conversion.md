# JobsPage Split + Radix Dialog Conversion — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Split the 3167-line `JobsPage.tsx` into focused components without changing behaviour, then convert all eleven hand-rolled overlays onto one accessible Modal built on `@radix-ui/react-dialog` (CTA-approved dependency).

**Architecture:** Part A is a purely mechanical extraction (types, four bottom-of-file modal/panel components, then the Global search tab and the three inline overlays) — props move verbatim, page-level state that two tabs share stays in the page and is passed down. Part B adds one shared `Modal` wrapper and re-points every overlay at it, so dialog semantics (`role`, `aria-modal`, labelled title, focus trap, Escape, focus restore) are implemented once. `ConfirmDialog` keeps its own Radix AlertDialog primitive; only its two measured nits are fixed.

**Tech Stack:** React 19, Tailwind 4, TanStack Query 5, `@radix-ui/react-dialog` (new, the only added dependency), Vitest + @testing-library/react (fireEvent, jsdom), Playwright MCP for browser proofs.

**Spec:** CTA audit 2026-10-05 (this conversation): scope = 11 overlays (`CreateApplicationModal.tsx:107`, `ProfileUploadModal.tsx:111`, `ResumeUploadModal.tsx:79`, `SessionExpiredModal.tsx:70`, `TrackerPage.tsx:625`, `JobsPage.tsx:1882/2001/2102` inline + the three bottom-of-file modals), sequence = split first so `JobsPage.tsx` is not touched twice, native `<dialog>` rejected because its semantics cannot be asserted in jsdom, `#13 + secrets` is a **separate later plan** (independent subsystem).

## Global Constraints

- Behaviour-preserving split: no visual or interaction change in Part A. Any visual change in Part B must be measured, never assumed.
- Only new dependency allowed: `@radix-ui/react-dialog`. Nothing else enters `package.json`.
- Gates after every task, quoted with exit codes: `npx tsc --noEmit -p tsconfig.json` → 0; `npx eslint .` → 0 errors and ≤ 95 warnings (baseline; Part A should _reduce_ it); `npx vitest run` → all green (7 files / 25 tests today); `npm run build` → exit 0.
- Every task ends in one conventional commit (body lines ≤ 100 chars; `TURBO_CONCURRENCY=1 NODE_OPTIONS="--max-old-space-size=1536" git commit` to survive the hook on this 8 GB box). Push only on the user's explicit word.
- Client test conventions: `@testing-library/react` + `fireEvent` (no user-event), jsdom; install the in-memory `localStorage` shim **before** importing anything that pulls `stores/authStore` (Node 25's native localStorage shadows jsdom's).
- Browser proofs use the throwaway-stack recipe: `mongodb-memory-server` on port 27018 **with an explicit dbName** (`getUri("jobtailor_render")` — bare `getUri()` writes into `test`), API started with `MONGODB_URI` overridden so Atlas is unreachable, boot/seed scripts deleted afterwards, ports 5000/5173/27018 verified free.
- Turbo caches: forced runs only (`--force --concurrency=1`); a `FULL TURBO` replay proves nothing.
- Out of scope: `#13` deployment, keyboard DnD (`@dnd-kit/sortable` decision), onboarding, digest/cover-letter/templates.

---

### Task 0: Commit the plan into the repo

**Files:**

- Create: `docs/superpowers/plans/2026-10-05-jobspage-split-and-dialog-conversion.md` (copy of this file)

- [ ] **Step 1:** Copy this plan file into `docs/superpowers/plans/2026-10-05-jobspage-split-and-dialog-conversion.md` (repo convention: the ghost and H-batch plans live there).
- [ ] **Step 2:** `git add docs/superpowers/plans/2026-10-05-jobspage-split-and-dialog-conversion.md && git commit -m "docs: plan the JobsPage split and dialog conversion"` (prettier may reformat — let lint-staged run).

---

## Part A — Split `JobsPage.tsx` (behaviour-preserving)

Verified structure of `apps/client/src/pages/JobsPage.tsx` (3167 lines): main component `:52-2263` (≈28 `useState`, mutations incl. `stillHiringMutation:130` used from three places); `statusColor:2264`; `JobDetailPanel:2276-2538` (props: `job, isParsing, onParse, onCreateApplication, onQuickATSCheck, resumes?, onAttachResume, isAttaching?`); `JDPasteModal:2539-2872` (props: `onSubmit, isLoading, onClose`); **local** `CreateApplicationModal:2873-2988` (props: `job, resumes, onSubmit, isLoading, onClose` — a _different_ contract from `components/CreateApplicationModal.tsx`, which takes `onClose, preselectedJobId, preselectedResumeId` and self-fetches); `focusColor:2989`; `RegisterSourceModal:3000-3167`. Inline overlays in the main component: SaveSearch `:1999`, Upload `:2082`, QuickATS `:2100`. Client eslint warns at `max-lines: 300` and `max-lines-per-function: 200` — JobsPage currently feeds the warning baseline; Part A must shrink it measurably.

**Extraction convention for every Part A task:** cut the block verbatim into the new file, add the imports it needs, keep the prop object shape byte-identical, import it back in `JobsPage.tsx`. No renames of props, no state hoisting, no JSX reformatting beyond what prettier does. Each task is independently revertable and reviewable.

### Task A1: Lift shared types and colour helpers

**Files:**

- Create: `apps/client/src/pages/jobs/jobs-shared.ts`
- Modify: `apps/client/src/pages/JobsPage.tsx:13-50,2264-2275,2989-2999`

**Interfaces:**

- Produces: `IParsedJD`, `IJob`, `IResume` (exact current shapes), `statusColor(status: string): string`, `focusColor(key: string): string` — consumed by every later extraction and by `JobsPage.tsx`.

- [ ] **Step 1:** Move `IParsedJD`/`IJob`/`IResume` (`:13-50`), `statusColor` (`:2264-2275`), `focusColor` (`:2989-2999`) into `jobs-shared.ts` with `export` on each.
- [ ] **Step 2:** In `JobsPage.tsx` delete the moved blocks and add `import { IParsedJD, IJob, IResume, statusColor, focusColor } from "./jobs/jobs-shared";`.
- [ ] **Step 3:** Gates: `npx tsc --noEmit -p tsconfig.json` → 0; `npx vitest run` → green.
- [ ] **Step 4:** Commit `refactor(client): lift JobsPage local types and colour helpers`.

### Task A2: Extract `JobDetailPanel`

**Files:**

- Create: `apps/client/src/components/jobs/JobDetailPanel.tsx`
- Modify: `apps/client/src/pages/JobsPage.tsx:2276-2538` (delete), plus import at top.

**Interfaces:**

- Consumes: `IJob`, `IResume` from `jobs-shared.ts`; `GhostChip` from `../GhostChip`.
- Produces: `JobDetailPanel({ job, isParsing, onParse, onCreateApplication, onQuickATSCheck, resumes, onAttachResume, isAttaching })` — props moved byte-identically; optional props stay optional.

- [ ] **Step 1:** Move `:2276-2538` into the new file; mark the component `export function JobDetailPanel(...)`; keep the `GhostChip` usage (`:1918`-region is _not_ here — the panel's own GhostChip if present moves with it).
- [ ] **Step 2:** Replace the block in `JobsPage.tsx` with `<JobDetailPanel … />` usage (already exists at the call site; only the definition moves).
- [ ] **Step 3:** Gates as in A1; the `pages.test.tsx` JobsPage gate must stay green untouched.
- [ ] **Step 4:** Commit `refactor(client): extract JobDetailPanel from JobsPage`.

### Task A3: Extract `JDPasteModal`

**Files:**

- Create: `apps/client/src/components/jobs/JDPasteModal.tsx`
- Modify: `apps/client/src/pages/JobsPage.tsx:2539-2872`

**Interfaces:**

- Produces: `JDPasteModal({ onSubmit, isLoading, onClose })` with the `onSubmit` payload type copied verbatim (`companyName, jobTitle, location, workType, employmentType, jdRawText, jobLink?`).

- [ ] **Step 1:** Move the block; note it references `showUploadModal` (`:2859` is inside this range) — keep that reference exactly as-is (it is a prop of this modal's own markup; if it resolves to a page-level variable, add it to props in the same task and pass it at the call site).
- [ ] **Step 2:** Gates; commit `refactor(client): extract JDPasteModal from JobsPage`.

### Task A4: Extract the local `CreateApplicationModal` under a new name

**Files:**

- Create: `apps/client/src/components/jobs/CreateApplicationFromJobModal.tsx`
- Modify: `apps/client/src/pages/JobsPage.tsx:2873-2988`

**Interfaces:**

- Produces: `CreateApplicationFromJobModal({ job, resumes, onSubmit, isLoading, onClose })`.

- [ ] **Step 1:** Move `:2873-2988` into the new file **renamed** `CreateApplicationFromJobModal` — the name `CreateApplicationModal` is already taken by `components/CreateApplicationModal.tsx`, whose contract is different (self-fetching, `preselectedJobId`). Do **not** unify the two here; deduping is a separate decision because the shared one fetches its own resumes.
- [ ] **Step 2:** Update the JobsPage call site + import.
- [ ] **Step 3:** Gates; commit `refactor(client): extract and rename the JobsPage application modal`.

### Task A5: Extract `RegisterSourceModal`

**Files:**

- Create: `apps/client/src/components/jobs/RegisterSourceModal.tsx`
- Modify: `apps/client/src/pages/JobsPage.tsx:3000-3167`

**Interfaces:**

- Produces: `RegisterSourceModal(...)` with its current props block copied verbatim (read `:3000-3014` at execution and keep it).

- [ ] **Step 1:** Move the block; `focusColor` comes from `jobs-shared.ts`.
- [ ] **Step 2:** Gates; commit `refactor(client): extract RegisterSourceModal from JobsPage`.

### Task A6: Extract the Global search tab into `GlobalSearchPanel`

**Files:**

- Create: `apps/client/src/components/jobs/GlobalSearchPanel.tsx`
- Modify: `apps/client/src/pages/JobsPage.tsx` (delete the global-tab body; keep the tab switcher)

**Interfaces:**

- Moves (state ownership transfers with the component): `globalSearchInput, globalLocationInput, globalWorkType, globalEmploymentType, globalSalaryMin, globalSortBy, globalHideGhosts, globalPage, submittedQuery, submittedLocation, selectedSearchJob, showSaveSearchModal-state-block, saveSearchName` and the global-tab queries/mutations that only this tab uses (identified at execution by the variables referenced only inside `:900-1998`).
- Stays in `JobsPage` and is passed down: `stillHiringMutation` (used by the tracker tab at `:1257` too) → prop `onStillHiring(jobId: string)`; anything the tracker tab also references (verified by grep before the move).
- Produces: `GlobalSearchPanel({ onStillHiring })` — everything else self-contained.

- [ ] **Step 1:** Before moving, run `grep -n "<each candidate variable>" src/pages/JobsPage.tsx` and record which are referenced outside the global-tab range; only truly-global ones become props. Write the found list into the commit body.
- [ ] **Step 2:** Move the JSX body (`global` tab branch) + its exclusive state/queries into `GlobalSearchPanel.tsx`; keep markup untouched.
- [ ] **Step 3:** Gates. New expectation: `npx eslint src/pages/JobsPage.tsx` reports **0** `max-lines`/`max-lines-per-function` warnings, and `wc -l` on the file is ≤ 1200. If the remaining tracker-tab body still trips a warning, extract `TrackerBoardPanel` as a follow-up task in the same style rather than adjusting the lint baseline.
- [ ] **Step 4:** Commit `refactor(client): move the global search tab into GlobalSearchPanel`.

### Task A7: Extract the three inline overlays as plain components

**Files:**

- Create: `apps/client/src/components/jobs/SaveSearchModal.tsx`, `UploadResumeInlineModal.tsx`, `QuickATSCheckModal.tsx`
- Modify: `apps/client/src/pages/JobsPage.tsx:1999-…,2082-…,2100-…`

**Interfaces:**

- Produces: `SaveSearchModal({ …onSubmit, onClose })`, `UploadResumeInlineModal({ …onUpload, onClose })`, `QuickATSCheckModal({ …result/props as found, onClose })` — props read from the call sites at execution and kept verbatim.

- [ ] **Step 1:** Move each `showX && (<div className="fixed inset-0 …">…)` block into its component; the page keeps `const [showX, setShowX] = useState(false)` and renders `<SaveSearchModal open={showX} onClose={() => setShowX(false)} … />`-style props. They remain hand-rolled `fixed inset-0` divs — Part B converts them.
- [ ] **Step 2:** Gates; expect the eslint warning count for JobsPage files to drop further; record the new total (baseline was 95).
- [ ] **Step 3:** Commit `refactor(client): lift the three inline JobsPage overlays into components`.

---

## Part B — Dialog conversion (one shared Modal, eleven call sites)

### Task B1: Add `@radix-ui/react-dialog` and build `Modal`

**Files:**

- Modify: `apps/client/package.json` (+ `@radix-ui/react-dialog`)
- Create: `apps/client/src/components/ui/Modal.tsx`
- Test: `apps/client/src/tests/modal.test.tsx`

**Interfaces:**

- Produces (consumed by B2–B7):

```tsx
export interface ModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string; // rendered as Dialog.Title — always visible
  description?: string; // Dialog.Description when given
  children: React.ReactNode; // the modal body
  contentClassName?: string; // passes the site's current visual classes
  showClose?: boolean; // default true: X button with aria-label="Close"
}
export function Modal(props: ModalProps): JSX.Element;
```

- [ ] **Step 1 (red):** `npm install @radix-ui/react-dialog` (workspace `apps/client`), then write `src/tests/modal.test.tsx` covering, against the real component: `getByRole("dialog")` present when `open`; `aria-modal="true"`; accessible name === `title`; description rendered; Escape fires `onOpenChange(false)`; overlay click does the same; focus moves into the dialog on open and returns to the previously focused element on close; close button labelled "Close". Render harness: `MemoryRouter` not needed; `QueryClientProvider` not needed; plain `render(<Modal …/>)` after the localStorage shim (Radix portals into `document.body`, so `screen` sees it).
- [ ] **Step 2:** Run `npx vitest run src/tests/modal.test.tsx` → FAIL (module `ui/Modal` missing).
- [ ] **Step 3 (green):** Implement `Modal` on Radix primitives: `Dialog.Root open onOpenChange` → `Portal` → `Overlay className="fixed inset-0 bg-black/40 z-50"` → `Content aria-describedby={undefined} className={contentClassName}` containing `Title`, optional `Description`, `Close asChild` X button, `children`. Keep `Content` centred with `fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2` so existing site classes only style the panel.
- [ ] **Step 4:** Run the test → PASS; run the whole client suite → green.
- [ ] **Step 5:** Commit `feat(client): add a shared Radix dialog Modal wrapper`.

### Task B2: Convert `SessionExpiredModal`

**Files:**

- Modify: `apps/client/src/components/SessionExpiredModal.tsx:70` (overlay root)

- [ ] **Step 1:** Replace the outer `fixed inset-0` div + inner panel with `<Modal open onOpenChange title="Session expired" contentClassName={…current panel classes…}>`; keep all body markup and the re-login action unchanged (this modal is intentionally not Escappable-by-accident — if it must stay modal-locked, pass a guard so `onOpenChange(false)` is ignored; state the choice in the commit body).
- [ ] **Step 2:** Gates; commit `refactor(client): SessionExpiredModal onto the shared Modal`.

### Task B3: Convert the shared `CreateApplicationModal`

**Files:**

- Modify: `apps/client/src/components/CreateApplicationModal.tsx:107`

- [ ] **Step 1:** Same replacement; title = the modal's current heading text (read it at execution).
- [ ] **Step 2:** Gates — `pages.test.tsx` (TrackerPage gate) and `tracker-delete-dialog.test.tsx` must stay green; commit `refactor(client): CreateApplicationModal onto the shared Modal`.

### Task B4: Convert the two upload modals

**Files:**

- Modify: `apps/client/src/components/ProfileUploadModal.tsx:111`, `apps/client/src/components/ResumeUploadModal.tsx:79`

- [ ] **Step 1:** Convert both; keep each `<form>` and file-input behaviour identical.
- [ ] **Step 2:** Gates; commit `refactor(client): upload modals onto the shared Modal`.

### Task B5: Convert the three extracted Jobs modals

**Files:**

- Modify: `apps/client/src/components/jobs/JDPasteModal.tsx`, `CreateApplicationFromJobModal.tsx`, `RegisterSourceModal.tsx`

- [ ] **Step 1:** Convert each to `<Modal>`; body markup untouched.
- [ ] **Step 2:** Gates; commit `refactor(client): extracted jobs modals onto the shared Modal`.

### Task B6: Convert the remaining four overlays

**Files:**

- Modify: `apps/client/src/components/jobs/SaveSearchModal.tsx`, `UploadResumeInlineModal.tsx`, `QuickATSCheckModal.tsx` (from A7), `apps/client/src/pages/TrackerPage.tsx:625` (`ApplicationDetailModal`)

- [ ] **Step 1:** Convert all four. For `ApplicationDetailModal`, title = the application's `jobId.jobTitle` + company line rendered through `Dialog.Title` so the accessible name stays meaningful.
- [ ] **Step 2:** Gates. At this point `grep -rn "fixed inset-0" apps/client/src --include=*.tsx | grep -v ConfirmDialog | grep -v "components/ui/Modal" | grep -v "layout/Layout"` returns **only** the drawer backdrop in `Layout.tsx` (decorative, correct) — quote this grep in the commit body.
- [ ] **Step 3:** Commit `refactor(client): all remaining overlays onto the shared Modal`.

### Task B7: `ConfirmDialog` nits

**Files:**

- Modify: `apps/client/src/components/ConfirmDialog.tsx:27` + action buttons; `apps/client/src/tests/tracker-delete-dialog.test.tsx`

- [ ] **Step 1 (red):** Update the dialog tests to expect `role="alertdialog"` (Radix's own semantics once the explicit `role="dialog"` override at `:27` is removed) and add `expect(confirmButton).toHaveAttribute` height ≥ 44 via `getBoundingClientRect` stub? — no: assert the **class** `min-h-[44px]` in the component and the rendered geometry in the browser probe (B8). Run → FAIL on the role assertions.
- [ ] **Step 2 (green):** Delete the `role="dialog"` + `aria-modal="true"` props (Radix supplies both, with `alertdialog` for AlertDialog), add `min-h-[44px]` to the Cancel/Action buttons.
- [ ] **Step 3:** Gates; commit `fix(client): let ConfirmDialog speak as an alertdialog and widen its actions`.

### Task B8: Full verification and docs

**Files:**

- Modify: `TODO_PLAN.md` (C-2 bullet), `MVP_STATUS.md`, `README.md`, `SETUP.md`, `docs/architecture.md`

- [ ] **Step 1:** All four gates, quoted (tsc / eslint with the new lower warning count / vitest with the new file+test totals / build).
- [ ] **Step 2:** Browser probe with the throwaway stack (one boot): for each converted dialog — open it through the real UI path, assert `role`, `aria-modal`, accessible name, focus lands inside, Escape closes without side effect, focus returns; then re-probe C-1 geometry at 375/768/1440 and quote `mainWidth`/`mainScrollWidth` to prove no layout regression. Delete boot scripts, free the ports.
- [ ] **Step 3:** Docs: C-2 bullet in `TODO_PLAN.md` moves to "converted (11/11); keyboard DnD still open pending the `@dnd-kit` decision"; re-measure test totals and sync the four baseline docs in one `docs:` commit.
- [ ] **Step 4:** Report. No push without the user's word.

---

## Self-review

- **Spec coverage:** 11 overlay sites → B2 (`SessionExpiredModal`), B3 (`CreateApplicationModal`), B4 (2 uploads), B5 (3 jobs modals), B6 (3 inline + `TrackerPage.tsx:625`) = 11. `JobsPage.tsx:3167` split → A1–A7. CTA nits (`role=dialog` downgrade, 37 px actions) → B7. Drawer backdrop explicitly left decorative. `#13` and DnD are out of scope by design.
- **Placeholders:** none — every task names files, anchors and acceptance commands; the only "read at execution" items are verbatim prop blocks whose content must not be paraphrased.
- **Type consistency:** `Modal`'s single contract is defined in B1 and consumed unchanged in B2–B6; `jobs-shared.ts` names (A1) are what A2–A7 import; the rename in A4 is the only intentional name change and is called out at its call site.

## Execution handoff

Two options: **subagent-driven** (fresh subagent per task, review between tasks) or **inline** (this session, batch with checkpoints). Given the repo conventions (verify-first, gates quoted per task, single-session execution to completion) and that every task's context lives in this conversation, **inline execution** is the fit; subagent-driven would re-brief every task from scratch.
