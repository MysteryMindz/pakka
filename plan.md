# Pakka: collaborator handoff and next build plan

**Repository:** https://github.com/MysteryMindz/pakka (`main`)
**Status, 29 November 2026:** Working synthetic-only prototype. Commit `3315be3` passed [GitHub Actions](https://github.com/MysteryMindz/pakka/actions/runs/46229679138): tests, browser journeys, production build, and keyless Docker startup. This plan records working code and remaining work separately.

## Direction and credit

The teammate's original **Pakka Round 2 plan.md** defined the whole-hospital patient, nurse, doctor, and Ayushman desk journey and features B1-B13. Preserve that vision. Our change was the build order: one modular Next.js/TypeScript app, a shared SQLite-backed visit record, and working slices with source text, explicit confirmation, and version invalidation. The original plan should accompany this handoff. The [system design](docs/superpowers/specs/2026-11-28-pakka-system-design.md) explains the architecture, but its old feature-status table predates the current code.

Pakka helps patients speak through a hospital visit and helps staff confirm information before it travels to another role. It does not diagnose, prescribe, establish scheme eligibility, submit a claim, or promise approval.

## Run the current product

From the repository root:

```sh
docker compose up --build
```

Open `http://localhost:3000`. No API key is required. The old single-page claims demo remains on port 3002 with `docker compose --profile legacy up --build legacy`.

For development, use Node.js 24.15+:

```sh
cd product
npm ci
npm run dev
```

Use **fictional people and documents only**. Follow the [core runbook](product/docs/core-runbook.md) for the exact demo and reset steps.

| Working journey | URL | Current behavior |
| --- | --- | --- |
| Shared inpatient case | `/case/SYN-IPD-001` | Source-linked facts, versions, audit and synthetic reset. |
| Doctor | `/doctor/SYN-IPD-001` | Review and confirm narrow implant and fictional medicine details; publish playback; see teach-back differences and saved patient questions; acknowledge the claim version. |
| Patient | `/patient/SYN-IPD-001` | Hear/read a confirmed English instruction, repeat it back, and ask a reviewed voice/text question. Only the current instruction can answer; unknown questions persist for the doctor. Explicit before/after-food facts work only when said by the doctor. |
| Ayushman desk | `/desk/SYN-IPD-001` | Upload and manually review a synthetic label, block a note/label conflict, and export a versioned PDF after current doctor acknowledgment. |
| OPD arrival | `/h/demo-ggh/register` | English one-question intake, exact source text, read-back/correction, synthetic token and limited danger-phrase warning. |
| Nurse and board | `/nurse`, `/board` | Staff-controlled token call, name-free public board and synthetic warning inbox with acknowledgment. |
| Hospital information | `/h/demo-ggh/ask` | English answers from a versioned fictional facility file; unknown/clinical questions go to staff. |

`product/src/domain/` holds pure rules; `product/src/server/` owns SQLite and transactions; `product/src/app/api/` exposes route handlers; `product/src/app/` contains screens. Synthetic fixtures are in `product/seed/`; checks are in `product/tests/`. Root `server.mjs` and `public/` are the retained legacy demo.

## Feature status against the teammate's plan

| Feature | Current state | Main gap |
| --- | --- | --- |
| B1 Voice registration | Partial | Reviewed Indian languages, switching, richer intake and real-device speech tests. |
| B2 Ask hospital | Partial | Broader reviewed multilingual content and admin edits. |
| B3 Department/token/queue | Partial | Real feed, staff rerouting, justified waits and room directions. |
| B4 Voice guide | Not built | Confirmed-order-derived lab/pharmacy/return steps and spoken navigation. |
| B5 Doctor-patient bridge | Partial | Live two-way translation; current teach-back flags differences, not comprehension. |
| B6 Care plan and memory | Partial | Multiple medicines, tests, warnings, follow-up and longitudinal changes. |
| B7 Phone registration | Not built | Shared-controller simulator, then an authorized phone/SMS service. |
| B8 Scheme helper | Not built | Source/versioned guidance requiring Ayushman desk verification. |
| B9 Red-flag safety | Partial | Reviewed phrase coverage and operational escalation; current keyword list is not clinical triage. |
| B10 Nurse view | Partial | Assisted intake, vitals, authenticated actions and worklist. |
| B11 Doctor view | Partial | Token worklist, richer notes and translated bridge. |
| B12 Ayushman desk | Partial | Official state/package rules, more documents, pre-auth/query paths and integration. Current rule is illustrative. |
| B13 Admin | Partial | Editable/versioned facility/rule content, roles and QR posters. Reset exists. |

## Next build order

1. **Richer confirmed care plan, then B4 guide.** Let the doctor explicitly enter and confirm multiple medicines, tests, follow-up and warnings with exact source words. Generate ordered lab, pharmacy and return steps only from confirmed items and a versioned fictional room map. Add reviewed “Where now?” and “I'm done” voice commands with typed fallback. An edit must invalidate dependent answers and steps. Browser-test two tests plus two medicines producing the intended three-step route. Never invent a room, queue length or clinical instruction.
2. **Multilingual patient voice.** Add explicit language choice and reviewed Tamil/Hindi/Odia packs one at a time. Preserve original words and review the transcript before saving. Test real devices/speakers as well as simulated browser recognition. Wispr Flow currently dictates into focused staff fields; it is not an embedded API. A provider must remain optional so startup stays keyless.
3. **Staff, admin and scheme preparation.** Add nurse-assisted intake/vitals and doctor worklists; then versioned hospital content and admin review. Use sourced state-specific PM-JAY rules before calling a checklist official. Keep OPD separate from inpatient claims.
4. **Access and real-world controls.** Build a labeled phone simulator before real authorized telephony. Add authentication, role permissions, consent, retention/deletion, accessibility and clinical-language review before real data.

Each slice needs a patient-to-staff browser journey, meaningful domain/service failure tests, typecheck, production build and keyless Docker check. Preserve the module boundaries above.

## Safety and truth rules

- Unsaid values stay blank. An unconfirmed clinical number is never spoken to a patient.
- Speech never satisfies a required document. Uploaded bytes need human review; conflicting evidence blocks readiness.
- A correction makes dependent playback, answers, acknowledgment or export stale. Old downloaded PDFs cannot be revoked, so each carries its version.
- OPD registration never creates a PM-JAY claim. No real hospital feed, official rule, eligibility lookup, AI model, phone line, translation provider or government portal is connected yet.
- Commit no secrets, real patient details, `product/data/`, generated files or unreviewed research notes.

## Verify and collaborate

```sh
# repository root
npm test
cd product
npm test
npm run typecheck
npm run build
npm run test:e2e
```

GitHub Actions repeats these and starts Docker. The published baseline had **5 legacy tests, 56 product tests and 13 browser journeys passing**. Report new work as verified only after its own checks and CI pass. Work on a branch and open a pull request for review before merging into `main`. GitHub now reports `muhammedamaan790` with **write** access. The original Codex workspace's `research/` folder was deliberately not published; it contains historical and superseded audits.

The hackathon also requires a **YouTube demo no longer than three minutes** and a **PDF pitch deck**. Those submission artifacts are not part of this code handoff. A live link is optional. Keep prototype claims separate from real-world validation.
