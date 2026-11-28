# Pakka Core Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a keyless, synthetic, cross-role Pakka core in which spoken information becomes confirmed, source-linked facts; corrections invalidate dependent patient instructions and claim preparation.

**Architecture:** Create a modular Next.js/TypeScript app beside the existing one-page prototype, keeping the latter as a working fallback until parity. Pure domain functions handle status, comparison, and invalidation; server services own SQLite transactions, revisions, audit events, and adapters. UI pages submit commands and render server state; no claim or clinical readiness decision lives only in a browser component.

**Tech Stack:** Node.js 24.15+, Next.js App Router, TypeScript, built-in `node:sqlite`, Vitest, Playwright, Docker Compose. Pin compatible stable dependency versions in `product/package-lock.json` during Task 1; the friend's Next.js 15 and example model name are not binding.

**Spec:** [`docs/superpowers/specs/2026-11-28-pakka-system-design.md`](../specs/2026-11-28-pakka-system-design.md)

## Global Constraints

- All patient identities, spoken content, attachments, and hospital details in the first release are **synthetic**. Display this on every case page and export.
- The app's main screen must open without credentials or API keys. A missing speech/AI provider is labeled; fixtures are visibly marked.
- A spoken answer never satisfies a required document. Upload presence and human review are different facts.
- Every clinical number or negation shown or spoken to a patient comes from a current clinician-confirmed instruction version.
- Teach-back matching reports the details repeated in that attempt and a clinician review state; it never declares clinical understanding.
- A claim case may be created only from a linked inpatient episode; OPD has no automatic PM-JAY claim.
- Existing `server.mjs`, `public/`, `tests/core.test.mjs`, `Dockerfile`, and `docker-compose.yml` remain runnable until the new app passes the complete core browser path.
- No live government portal, hospital system, SMS, or phone integration is implied by the synthetic build.
- Do not collect or enter real patient data during implementation, tests, or recordings.

## Review Focus

1. A stale doctor tab submits a correction after another tab changed the visit: reject with the current revision and show a reload/review prompt (Task 4 test).
2. A voice turn says “do not take two tablets” or contains an ambiguous dose: do not extract a confirmed positive instruction or play it to the patient (Tasks 3 and 6 tests).
3. A sticker is uploaded but its contents differ from the note: keep the claim blocked until a human-reviewed evidence value resolves it (Task 8 test).
4. A browser lacks microphone or speech output support: keep the visible transcript, text input, and labeled replay path usable (Tasks 5–7 browser checks).
5. A signed/exported record changes later: mark the old revision superseded in the app and block a new export until a new acknowledgment; never imply a downloaded PDF was revoked (Tasks 4 and 9 tests).

---

## File map

| Area | Planned responsibility |
| --- | --- |
| `product/src/domain/model.ts` | Encounter, fact, source, instruction, evidence, and revision types. |
| `product/src/domain/commands.ts` | Pure command validation and state transitions. |
| `product/src/domain/dependencies.ts` | Affected-output calculation when a fact changes. |
| `product/src/domain/teachback.ts` | Explicit slot comparison; discrepancy, not comprehension verdict. |
| `product/src/domain/claims.ts` | Deterministic checklist and document/review/conflict rules. |
| `product/src/server/store.ts` | SQLite schema, transactions, revision checks, idempotency, synthetic seeding. |
| `product/src/server/visit-service.ts` | Domain commands, persistence, audit event, read model. |
| `product/src/server/voice.ts` | Patient capture/TTS provider interface, browser/keyless capability status, fixture labeling. |
| `product/src/app/api/visits/**` | Thin HTTP routes calling the visit service. |
| `product/src/app/(demo)/**` | Patient, doctor, Mitra, and case overview screens. |
| `product/seed/**` | One fictional inpatient case, language phrases, reviewed evidence values, illustrative package checklist. |
| `product/tests/**` | Domain, service, HTTP, and browser tests. |
| Existing root files | Untouched fallback until Task 10 cutover, then retained under `legacy/` or removed only after review. |

The plan does **not** create all folders from the friend's file tree in advance. Stage 3+ modules get files when their own working path is implemented.

## Interfaces fixed for this core

```ts
type EncounterKind = 'opd' | 'inpatient';
type FactStatus = 'proposed' | 'confirmed' | 'conflict' | 'withdrawn';
type SourceKind = 'patient_turn' | 'staff_turn' | 'document_review' | 'staff_entry';
type OutputKind = 'patient_playback' | 'teachback' | 'claim_pack';

interface SourceRef { kind: SourceKind; id: string; exactText?: string; }
interface Fact { id: string; kind: string; value: string; source: SourceRef; status: FactStatus; revision: number; }
interface Encounter { id: string; kind: EncounterKind; revision: number; facts: Fact[]; }
interface CommandEnvelope<T> { encounterId: string; expectedRevision: number; actionId: string; actorRole: 'patient' | 'doctor' | 'mitra'; command: T; }
interface CommandResult { encounter: Encounter; invalidated: OutputKind[]; eventId: string; }
interface FactTransition { encounter: Encounter; invalidated: OutputKind[]; eventType: string; }
```

The exact command union is introduced by the task that first uses each command. `expectedRevision` is the last server revision the UI saw. `actionId` makes a repeated POST return the original result. Source text is captured before normalization; uncertain extraction stays proposed.

### Task 1: Preserve baseline and bootstrap the new app

**Files:** Create `product/package.json`, `product/next.config.ts`, `product/tsconfig.json`, `product/src/app/page.tsx`, `product/src/app/layout.tsx`, `product/src/app/globals.css`, `product/README.md`; modify root `README.md` only to identify old versus new; retain existing root code.

**Interfaces:** The new app's `GET /` displays a synthetic Pakka overview and links to a seeded case. No database or provider is required to render it.

- [ ] **Step 1: Record the baseline.** Run `npm test` at the root and save the five-test result in `product/README.md`; record that the workspace is not yet a Git repository.
- [ ] **Step 2: Check dependency identity and compatibility.** Review official Next.js/React/TypeScript package names and license; pin compatible stable versions and a lockfile. Do not execute a third-party bootstrap script blindly.
- [ ] **Step 3: Create the minimal App Router application.** Keep it in `product/` so the old app remains accessible; the first page says “Synthetic demonstration” and works without `.env`.
- [ ] **Step 4: Verify.** Run `npm run build` and `npm run start` inside `product/`; HTTP GET `/` must return 200 and the synthetic label. Do not claim Docker has passed yet.
- [ ] **Step 5: Record the checkpoint.** Initialize local Git if the environment permits and commit only reviewed source/lockfile; otherwise record that commits are unavailable and keep a change log.

### Task 2: Define encounter types and OPD/IPD boundary

**Files:** Create `product/src/domain/model.ts`, `product/src/domain/commands.ts`, `product/tests/domain/encounter.test.ts`.

**Interfaces:** Produce `createEncounter(id: string, kind: EncounterKind): Encounter` and `canOpenClaim(encounter: Encounter): boolean`. Later tasks use the types above.

- [ ] **Step 1: Write tests.** An OPD encounter returns `false` for `canOpenClaim`; a linked inpatient demo encounter returns `true`; a new encounter has revision `0` and no facts.
- [ ] **Step 2: Run the focused test and observe failure.** `npx vitest run product/tests/domain/encounter.test.ts` from the workspace or the equivalent package script from `product/`.
- [ ] **Step 3: Implement the two pure functions and types.** Do not introduce real eligibility logic; inpatient kind is a necessary, not sufficient, condition for a real PM-JAY claim.
- [ ] **Step 4: Run focused tests; commit/checkpoint.**

### Task 3: Source-linked fact proposals and confirmation

**Files:** Modify `product/src/domain/commands.ts`; create `product/tests/domain/facts.test.ts`, `product/seed/encounter.json`.

**Interfaces:** Produce `applyFactCommand(encounter, command): FactTransition` for `ProposeFact`, `ConfirmFact`, and `CorrectFact`. These pure commands accept a `SourceRef` and actor role; server-assigned event IDs and persistence arrive in Task 4.

- [ ] **Step 1: Write tests.** A proposed value retains exact source words and stays proposed; doctor confirmation advances its revision; a correction creates a new revision and preserves the old audit source. Clinical text extraction, including negation and ambiguous numbers, belongs to Task 6.
- [ ] **Step 2: Run the focused test and observe failure.**
- [ ] **Step 3: Implement commands.** Only explicit actor confirmation changes status to confirmed. Reuse the existing literal claim extractor as a reference and preserve its existing tests; do not claim robust free-form clinical parsing.
- [ ] **Step 4: Run focused tests and the old `npm test`; commit/checkpoint.**

### Task 4: Persistent service, revisions, and dependent-output invalidation

**Files:** Create `product/src/domain/dependencies.ts`, `product/src/server/store.ts`, `product/src/server/visit-service.ts`, `product/tests/server/visit-service.test.ts`.

**Interfaces:** Produce `VisitService.get(id)`, `VisitService.execute(envelope): CommandResult`, and `VisitService.resetSyntheticCase(): Encounter`. `Store.transact(id, expectedRevision, actionId, update)` atomically saves the encounter and event.

- [ ] **Step 1: Write tests.** A corrected confirmed dose marks patient playback and teach-back stale; a corrected implant fact marks claim pack stale; an unrelated language preference does not stale a claim pack; a stale expected revision returns a conflict with current revision; a repeated action ID returns the original result; state survives store reopen; a superseded signed/exported revision is marked stale in the app.
- [ ] **Step 2: Run the focused test and observe failure.**
- [ ] **Step 3: Implement a small SQLite schema.** Persist encounter snapshots, fact revisions/sources, output statuses, audit events, idempotency records, and synthetic file metadata. Use a transaction for each command and a single local data directory/volume. Do not build full event sourcing.
- [ ] **Step 4: Run focused tests twice against a fresh temporary database, then the full domain suite; commit/checkpoint.**

### Task 5: HTTP routes and cross-role read model

**Files:** Create `product/src/app/api/visits/[id]/route.ts`, `product/src/app/api/visits/[id]/commands/route.ts`, `product/src/app/api/demo/reset/route.ts`, `product/tests/http/visits.test.ts`, `product/src/app/(demo)/case/[id]/page.tsx`.

**Interfaces:** `GET /api/visits/:id` returns the current encounter and derived role views; `POST /api/visits/:id/commands` accepts a `CommandEnvelope`, returns 200, 409 for stale revision, or 422 for malformed/invalid command. `POST /api/demo/reset` resets only synthetic data.

- [ ] **Step 1: Write HTTP tests.** Verify 200 read, 422 malformed, 409 stale, duplicate POST idempotency, no real-patient fixture, and that a second browser request sees the first one's change.
- [ ] **Step 2: Run focused tests and observe failure.**
- [ ] **Step 3: Add thin route handlers.** Validate input at the boundary and call `VisitService`; no duplicate readiness logic in routes. Start with polling after commands and on focus; do not add SSE until a queue/bridge need is measured.
- [ ] **Step 4: Run HTTP and browser smoke checks; commit/checkpoint.**

### Task 6: Staff dictation and verified clinical instructions

**Files:** Create `product/src/app/(demo)/doctor/[id]/page.tsx`, `product/src/domain/instructions.ts`, `product/tests/domain/instructions.test.ts`, `product/tests/browser/doctor.spec.ts`.

**Interfaces:** Doctor text entry accepts Wispr Flow as an external keyboard-like dictation tool. `proposeInstructionFromText(text, sourceRef)` returns explicit slots plus `needsReview`; `confirmInstruction` stores a current care-plan version only after doctor review.

- [ ] **Step 1: Write tests.** Numeric dose, frequency, duration, medication name, and negation are shown for confirmation; missing or ambiguous slots cannot be spoken; editing a confirmed instruction invalidates the old playback.
- [ ] **Step 2: Run focused tests and observe failure.**
- [ ] **Step 3: Build the doctor screen.** Show original words, extracted proposal, critical-value review, confirm/correct action, source and version; text remains usable without Wispr installed.
- [ ] **Step 4: Run focused and browser checks.** Manually dictate a synthetic phrase with Wispr Flow if installed; label this `NOT RUN` if the app is unavailable. Commit/checkpoint.

### Task 7: Patient voice, reviewed playback, and teach-back

**Files:** Create `product/src/server/voice.ts`, `product/src/domain/teachback.ts`, `product/src/app/(demo)/patient/[id]/page.tsx`, `product/tests/domain/teachback.test.ts`, `product/tests/browser/patient.spec.ts`, `product/seed/languages/en-ta.json`.

**Interfaces:** Patient may select a language and confirm the recognized text. `compareTeachBack(confirmedPlan, patientReply)` returns matched slots, mismatches, and `needsClinicianReview`; speech adapters return `live`, `unsupported`, or `seededReplay` status.

- [ ] **Step 1: Write tests.** “Twice” versus confirmed “three times” is a discrepancy; missing dose or negation yields review, not a pass; a corrected plan invalidates prior teach-back. General care-plan Q&A belongs to Stage 4.
- [ ] **Step 2: Run focused tests and observe failure.**
- [ ] **Step 3: Build patient read-back.** Start with a fixed English/Tamil synthetic phrase pack only if the team checks the clinical wording; otherwise English clinical playback and labeled translated sample. Keep source text/subtitles and a correction route. Browser mic/TTS are capability checked; unsupported devices use text and labeled replay.
- [ ] **Step 4: Run browser tests for supported and unsupported speech paths; record actual language review and live dictation evidence; commit/checkpoint.**

### Task 8: Mitra checklist, document review, and conflict handling

**Files:** Create `product/src/domain/claims.ts`, `product/src/app/(demo)/desk/[id]/page.tsx`, `product/src/app/api/visits/[id]/attachments/route.ts`, `product/seed/rules/angioplasty-demo.json`, `product/tests/domain/claims.test.ts`, `product/tests/http/attachments.test.ts`.

**Interfaces:** `evaluateClaim(case, facts, attachments, ruleVersion)` returns items with `missing`, `proposed`, `conflict`, `present_unreviewed`, or `ready`; `reviewAttachment` stores a human-reviewed value/source, and `resolveConflict` requires the independently reviewed source value plus doctor confirmation.

- [x] **Step 1: Write tests.** Spoken “sticker attached” leaves document missing; any uploaded file starts `present_unreviewed`; 3 × 18 in note versus reviewed 3 × 28 on sticker is `conflict`; changing only the doctor's words cannot clear it; reviewed corroborating evidence plus clinician correction clears it; removing an attachment invalidates readiness/sign-off. Sign-off invalidation is tested in Task 9.
- [x] **Step 2: Run focused tests and observe failure.**
- [x] **Step 3: Build the desk and attachment route.** Enforce synthetic-only PDF/PNG/JPEG size/type checks, persist file bytes and metadata in the local volume, show reviewed/unreviewed status, provide the precise spoken doctor question, and retain the actual file requirement.
- [x] **Step 4: Run domain, HTTP, and browser checks; commit/checkpoint.** The commit is the final checkpoint action after this document update.

### Task 9: Synthetic acknowledgment and versioned PDF

**Files:** Create `product/src/server/exports.ts`, `product/src/app/api/visits/[id]/export/route.ts`, `product/tests/server/exports.test.ts`, `product/tests/browser/desk.spec.ts`.

**Interfaces:** `acknowledgePreparedRecord(encounterId, expectedRevision, typedName)` creates a **synthetic demo acknowledgment** only when all local checks pass; `exportPreparedPack(id)` returns a PDF with revision, source/checklist versions, synthetic notice, and timestamp.

- [x] **Step 1: Write tests.** No export without all checks and acknowledgment; clinician/implant correction makes the old acknowledgment stale; a new acknowledgment enables a new versioned PDF; previous downloaded PDFs cannot be revoked and are labeled with their generation revision.
- [x] **Step 2: Run focused tests and observe failure.**
- [x] **Step 3: Implement the PDF and UI action.** The footer labels automated checks and a synthetic acknowledgment; it does not claim an active AI model, authenticated identity, or government approval. Unreviewed attachments are excluded.
- [x] **Step 4: Open the PDF in a viewer, inspect text and layout, then run tests; commit/checkpoint.** The latest downloaded one-page A4 PDF was rendered and visually inspected; the checkpoint commit follows this update.

### Task 10: Core integration, Docker cutover, and handoff

**Files:** Modify root `docker-compose.yml`, `Dockerfile`, `README.md`; create `product/tests/browser/core-journey.spec.ts`, `product/scripts/reset-demo.ts`, and a concise `product/docs/core-runbook.md`.

**Interfaces:** One command `docker compose up --build` starts the new main screen without any `.env` and seeds the synthetic case. Reset affects only synthetic state.

- [x] **Step 1: Write the end-to-end test.** Reset → doctor dictates or enters reviewed text → patient playback → wrong teach-back flagged → review → conflicting sticker remains blocked → reviewed resolution → acknowledgment/PDF → source edit invalidates pack; repeat after restart. The browser test covers the full UI path; a separate production-server restart check confirmed the stored visit revision survives restart.
- [x] **Step 2: Run the journey and observe the integration.** The first focused run passed; no missing integration surfaced. The later full four-journey run also passed.
- [x] **Step 3: Wire Docker/Compose and README.** The new app is the default Compose service with a named SQLite volume; the old demo remains in the `legacy` profile. No secrets in image or sample fixtures.
- [ ] **Step 4: Verify.** Run domain, server, HTTP, browser, typecheck, build, and Docker smoke tests; fresh clone on another machine when available. Check empty, malformed, duplicate, stale-revision, unsupported mic, and reset states.
- [ ] **Step 5: Finish cutover verification.** The new app is the default and the old code is retained as a labeled legacy reference. Docker smoke and fresh-clone checks remain before the cutover can be called fully verified; commit/checkpoint follows available checks.

## Future implementation plans, after the core gate

- **Stage 3 operations:** separate task plan for voice registration, department suggestion, staff-owned tokens/queues, nurse and doctor worklists, public board, warning handoff, and basic directions. Reuse `Encounter`, `VoiceTurn`, revision, and audit interfaces; create OPD encounters without claims.
- **Stage 4 continuity:** hospital knowledge base, current-plan questions, lab/pharmacy step sequencing, reviewed language packs and version invalidation.
- **Stage 5 access/admin:** shared phone simulator controller, real phone/SMS integration when authorized, scheme guidance with desk verification, content/rules admin and QR posters.
- **Stage 6 deployment readiness:** authenticated roles, consent, data retention/deletion, clinical language review, integration contracts, security review and real-world evaluation. No real patient data before the applicable approvals.

Each later plan must give exact files, interfaces, tests, and a browser path after its prerequisite stage works; creating speculative files for those stages now would make changes harder, not easier.

## Self-review and execution state (28 November 2026)

- All friend-plan feature groups B1–B13 appear in the design traceability table and a later stage. Tasks 1–10 implement the source-linked core and claim/teach-back handoff only.
- The current code remains runnable until Task 10. The five old tests passed before this plan was written.
- No doctor, nurse, Mitra, hospital, or bilingual clinical reviewer has tested the new product. Their absence limits claims, not the ability to build a synthetic prototype.
- A new pinned Next.js application and local Git baseline now exist. Tasks 1–5 have working implementation slices: a keyless main screen, synthetic OPD/IPD domain boundary, source-linked proposals/confirmation, SQLite persistence with revisions/idempotency, HTTP routes, and a shared case view. Task 6 has a narrow synthetic implant-size flow and complete English demo instruction grammar with doctor confirmation/publication. Task 7 has browser-capability-checked English playback and patient repeat-back with doctor-visible discrepancies; translation and real microphone/audio verification remain. Task 8 has the shared Mitra checklist, actual synthetic file bytes, independent manual label review, conflict handling, and doctor correction. Task 9 has synthetic doctor acknowledgment and a versioned PDF with stale-output blocking. Task 10 remains open.
- Verification at this checkpoint: new product unit/service/HTTP tests **38/38**, old app tests **5/5**, new app TypeScript check and production build passed; four Playwright journeys passed, including the combined doctor/patient/Mitra/stale-export path. The latest PDF rendered as one legible A4 page. The production server returned HTTP 200 without keys and the same stored visit revision after restart. Docker Compose now points to the new app, but Docker is not installed here, so container and clean-clone verification have not run.
- The checkboxes above remain the intended stepwise acceptance criteria; this progress note does not mark a whole task complete where its full browser or integration gate is still outstanding.
