# Pakka — spoken answers with traceable clinical and claim checks

Pakka is a **synthetic-only, keyless prototype** for a shared hospital visit. The new TypeScript app starts on the main screen without API keys. It joins a doctor-reviewed instruction, patient repeat-back, and an Ayushman claims desk in one versioned record. It prepares an illustrative claim pack; it does not submit a PM-JAY claim or decide payment.

## Start

```sh
docker compose up --build
```

Open <http://localhost:3000>, then open the linked synthetic case. Docker Compose keeps the SQLite record in a named volume. Use only fictional information and files.

For a local Node.js 24.15+ run:

```sh
cd product
npm ci
npm run dev
```

The [core runbook](product/docs/core-runbook.md) gives the exact doctor → patient → claims desk demo and reset steps. The [product README](product/README.md) explains current behavior and limits. The [design](docs/superpowers/specs/2026-11-28-pakka-system-design.md) maps the full friend-supplied hospital concept and later modules. The [core implementation plan](docs/superpowers/plans/2026-11-28-pakka-core.md) tracks this first working slice.

For teammates continuing the whole product, read [plan.md](plan.md) first. It maps the current code to the friend-supplied feature plan and gives the next build order.

## What works now

- Shared synthetic inpatient visit in SQLite with revisions, source words, audit events, duplicate-action protection, and stale-tab rejection.
- English voice-led synthetic OPD registration with read-back/correction, spoken number handling, a limited danger-phrase warning, and an idempotent department token. A staff-controlled demo queue updates the patient token page and a name-free public board.
- A synthetic nurse alert inbox records explicit danger phrases and acknowledgments; failed delivery is shown to the patient. A voice question screen answers only from versioned, fictional hospital information and routes unknown questions to staff.
- Doctor proposal and confirmation of a narrow implant-size fact and fictional medication instruction.
- English browser playback and patient repeat-back with a doctor-visible discrepancy; typed fallback when speech APIs are missing.
- A patient can ask a voice-reviewed care-plan question. Answers use only the current doctor-confirmed instruction and show its exact words; unanswered questions persist for the doctor to see.
- A separate illustrative claims checklist, uploaded document bytes, human-entered document review, and a blocked conflict when note and label disagree.
- Synthetic doctor acknowledgment and a versioned PDF that becomes unavailable for new export after a relevant edit.

Wispr Flow can dictate into focused text fields when installed. Browser speech recognition and speech playback depend on browser support. Neither real microphone accuracy nor clinical use is validated. The checklist is **not an official PM-JAY package rule**. The hospital-facing features in the design are being added in stages.

## Verify

From `product/`, run `npm test`, `npm run typecheck`, `npm run build`, and `npm run test:e2e`. The integrated browser journey is `product/tests/browser/core-journey.spec.ts`. [GitHub Actions](https://github.com/MysteryMindz/pakka/actions) checks these and the Docker startup on Linux after each push; the first two runs passed.

## Earlier demo

The previous single-page claims demo remains in `server.mjs` and `public/`. Run it with `docker compose --profile legacy up --build legacy` on <http://localhost:3002> or run `npm start` from the root. Its original instructions are preserved in [LEGACY.md](LEGACY.md). Root `npm test` runs its tests.
