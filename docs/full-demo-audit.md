# Full demo audit and repair handoff

## Scope and working rules

- Local branch: `codex/full-demo-audit`, based on `ca3a36b8fc725e2b1eadd6c6513af78630530b59`.
- Profile order: admin, doctor, patient, desk. Nurse actions are included where they are part of a shared workflow.
- All mutations use local synthetic data. No Render or other production configuration changes.
- The audit was completed without commits, pushes or merges. The user subsequently authorized committing and pushing only `codex/full-demo-audit` for teammate review. No merge to main or production deployment is authorized by that handoff.
- Evidence distinguishes source review, automated checks, browser interaction, and real speech/provider verification.

## Acceptance checklist

| ID | Profile / area | Acceptance boundary | Status |
| --- | --- | --- | --- |
| A1 | Admin accounts | Create, change role, disable, password reset; retain an active admin | Verified locally: browser account lifecycle and existing service protections |
| A2 | Admin content | Draft, validation, publication, patient-visible updates and source versions | Verified locally: existing publication journey plus failed-load recovery |
| A3 | Audit and erasure | Filtered access history; explicit local erasure revokes patient access | Verified locally: full-day filter, erasure and revoked patient sign-in |
| A4 | QR poster | Reachable registration URL, multilingual poster, role protection | Verified locally: three existing poster journeys |
| A5 | Assistant | Grounded answers, allowed navigation, explicit action confirmation, failure recovery | Verified locally: assistant journey, error recovery and warm-up/permission tests; real microphone still unverified |
| D1 | Doctor | Worklist, case summary, dictation proposals and critical-detail review | Verified locally: doctor, nurse, worklist-timezone and reported-input regressions |
| D2 | Doctor | Care-plan publication, correction, stale playback/teach-back and claim sign-off | Verified locally: care-plan journeys, partial-save retry, claim acknowledgment |
| P1 | Patient | Consent, three-language registration, correction, read-back, token, own-account access | Verified locally: registration/auth journeys and own-phone receipt/session regression; live speech unverified |
| P2 | Patient | Playback, teach-back, questions, guide, admission form and hospital answers | Verified locally: care-plan, patient-audit, voice-form, scheme and content journeys |
| P3 | Public/shared | Danger handling, queues, phone simulator and responsive/keyboard behavior | Verified locally: danger alerts, live token board, simulated phone flow, mobile and automated accessibility checks |
| M1 | Desk | Package selection, source facts, attachment validation/review, conflict handling | Verified locally: desk, claim-packages, core-journey and attachment service tests |
| M2 | Desk/shared | Care-team handoff, tasks, observed scheme steps and current-record PDF export | Verified locally: care-team, task delivery/completion, scheme/timeline journeys and parsed PDF download |
| V1 | Local release | Unit/service tests, type check, production build, browser suite, Docker smoke | Passed locally: 365 product + 5 legacy tests, 89 browser passes, type check/build, 20 Docker smoke checks |

## Findings and fixes

1. **Queue permission mismatch (reported, confirmed in source and browser):** admin/desk saw Call next but the API admitted only nurse/doctor. Queue calling is operational; its guard now admits the staff roles that have the queue screen. Clinical alert acknowledgment remains restricted to nurse/doctor. Admin/desk no longer see clinical controls they cannot use.
2. **Audit date filtering (reproduced):** a date-only end bound excluded the selected day's timestamps, and calendar dates were sent without the browser timezone. The UI now sends the full local day as UTC instants and rejects a reversed range.
3. **Stale assistant actions (reproduced):** a failed new request exposed the prior reply/action card under new request words. New requests clear that card, preserve failed request text for retry, and action retries retain their idempotency key.
4. **Assistant invented account uncertainty (reproduced with an injected provider):** known navigation and claim status now resolve from authenticated rules before invoking AI. No role or clinical permission is widened.
5. **Content failure hidden behind Loading (source confirmed, browser failure injected):** initial content/settings load failures now show a recoverable error and retry control.
6. **Numeric prescription parsing (reported and reproduced):** `Paracetamol 500 mg: 1 tablet 3 times a day after food for 5 days.` was rejected. Explicit numeric frequencies 1–4 are accepted alongside their word forms, punctuation is handled, and the dose guard highlights the numeric frequency. Source words and all uncertainty/conflict checks remain.
7. **BP separator parsing (reported and reproduced):** `BP 130 × 70` and `BP 130 x 70` were rejected. They now parse as an explicit BP pair. Extra numbers, hedges, impossible values and reversed readings remain refused.
8. **Pending audio race (reproduced):** a downloaded TTS reply could start after a microphone tap cancelled speech. A speech generation token now cancels pending audio as well as already playing audio; cancelled prompts cannot trigger hands-free listening.
9. **Microphone lifecycle (reviewed, simulated regression checks):** preparing vs listening is visible, immediately ended recognizers get one bounded warm-up retry, permission denial never retries, pending microphone access is cancelled on unmount, recorder resources are closed, and server failure triggers browser fallback with a shared temporary cooldown. This does not establish real speech/provider accuracy.
10. **Task recipient loading race (source and prior CI evidence):** a request entered before recipients loaded never filled its recipient; editing could retain an old recipient and urgency. Recipient derivation now follows the loaded staff list and edited command. Network failures are caught and task-send retries retain an idempotency key. Focused browser regression passed.
11. **Partially saved care-plan retry (reproduced):** when a proposal saved but its confirmation failed, retrying proposed the existing fact again and became stuck. Retries now resume the exact reviewed proposal, skip already confirmed matching items, and refuse an unexpectedly changed item. The injected confirmation-outage browser regression passed.
12. **Role/control mismatches (source review and browser checks):** admin clinical views exposed doctor-only writes; admin claim views exposed desk-only document writes; staff patient views exposed patient-only teach-back/conversation writes; doctors could edit scheme answers despite being read-only on that API. Controls now follow the existing API roles. Clinical privileges remain unchanged. Admin/desk operational queue permission is the explicit exception in finding 1.
13. **Patient freshness and recovery (browser regressions):** a previous multi-item care-plan answer could survive a direct transition to a newer published plan. Answers tied to the prior published revision are cleared. A failed care-plan refresh hides old clinical instructions and offers Retry care plan. Guide loading failures similarly expose a retry instead of retaining a silently outdated guide.
14. **Patient receipt routing (source review):** a staff-assisted registration opened with the own-device URL must not navigate the staff session into the patient profile. Only a receipt confirming a new patient session opens the visit directly. Other receipts retain the staff handover flow.
15. **Assistant case/source validation (injected-provider service regression):** AI case-bound actions must target the case actually selected by the request/page, and AI vital readings must quote words present in the request. An existing but different case ID or an invented valid BP no longer passes validation.
16. **Browser test resource leak (observed full-suite failure):** helper-created role contexts survived after their test and accumulated until Chrome refused a new login page with `ERR_INSUFFICIENT_RESOURCES`. A shared automatic fixture now closes those contexts after each journey. Existing spec changes outside the new regressions only switch to that fixture. This is test infrastructure, not app behavior.
17. **Missing favicon (browser observed):** the browser requested `/favicon.ico` and received 404. Added a small native Pakka P icon in the existing cream/forest colours. This is a static asset change; its final container response is checked separately from the completed workflow suite.

## Verification commands and results

- Baseline: 5 legacy tests, 360 product unit/service tests, and type check passed. The restricted-shell Vitest attempt could not spawn workers; the permitted single-worker run passed.
- Final local product unit/service suite: **365 tests in 71 files passed**. Legacy root suite: **5 tests passed**.
- Production build: passed. Final standalone type check after the test fixture changes: passed (`--incremental false`).
- Admin browser pass: 6/6 focused audit tests passed; related existing content, poster and assistant journeys passed in the preceding run.
- Focused medicine/BP/assistant service regressions: 29/29 passed.
- Pending-audio cancellation regression: passed after reproducing the failure.
- Simulated recognizer warm-up and denied-permission browser regressions: passed.
- New tests initially needed locator corrections (select accessible role and Next's separate route-announcer alert); those were test setup errors, recorded separately from product defects.
- Final complete Chrome browser run: **89 passed, 6 skipped, 0 unexpected failures, 0 flaky results**, 95 tests total, about 5.1 minutes. Saved report: `product/data/audit-browser-report.json` (ignored local artifact).
- Skips: one optional live-AI extraction test requiring a key, and five optional README screenshot-generation tests. These are not reported as feature passes.
- The preceding full run had 88 passes, 6 skips and one Chrome resource-exhaustion failure opening the queue test's login page. The cleanup fixture fixed the accumulating role contexts; the complete subsequent run passed without retries.
- Desktop admin and phone-sized claim screens were inspected visually on the local preview. No horizontal overflow was observed in those views. Automated mobile and accessibility checks passed; these are not a complete manual accessibility certification.
- Docker: `docker compose -p pakka-full-audit-20261201 up --build -d` built and started the repaired source. Port `3000:3000` served Pakka, with an isolated data volume, no root `.env` file and all optional provider keys empty. The initial run passed 19 smoke checks on a fresh volume. After the static favicon addition, the final container was rebuilt and all **20 smoke checks passed**, including the favicon response, rules/browser configuration, signed-out API protection, four staff sign-ins and screens, reported prescription structure, blocked admin clinical action, consent/read-back registration, new patient sign-in/view and cross-patient access refusal. Runtime inspection confirmed no provider keys and no `.env`/`.env.local` files inside the container. Report: `docker-smoke.json` in the review bundle.
- Before publication, `git diff --check` passed and the working tree remained unstaged on the baseline commit. The subsequent user-authorized publication uses a separate review branch; main and production are not changed.

## How a patient starts

- **Their own phone:** open `/h/demo-ggh/register?device=own`, accept consent, answer each question, review the read-back, and confirm. Keep the issued ID/password. Open my visit uses the patient session created for that registration.
- **Staff-assisted / shared kiosk:** staff opens Voice registration and completes the same reviewed flow. Hand the patient the receipt ID/password. The patient signs in on a separate browser/profile at `/login`; staff remains signed in as staff. A patient account is created by registration, not by the staff-account form.
- **Returning patient:** use the issued patient ID and password. Staff identity linking/reset requires the existing explicit identity-check flow; never give one patient's credentials to another.

## Remaining verification boundaries

- Microphone startup, recorder fallback, denied permission and pending-audio cancellation are covered with simulated browser/provider failures. Real microphone timing, accent/noise accuracy, speech-provider credits and Wispr Flow itself still require a device-level retest.
- No external AI or speech key was used for the aggregate local run. Provider validation uses controlled injected responses; this is not a claim of live provider performance.
- The public Render site has not received these repairs. Teammate review and an authorized merge/deploy are still required.
- Hospital content approval, clinical language review and real-patient operational/privacy readiness are outside this synthetic demo audit.
- Signed-out `/api/auth/me` correctly returns 401. The signed-in claim view had no console errors during the final visual check. The initially missing favicon is repaired separately; that cosmetic asset was added after the full workflow run.

## Teammate handoff

Read `docs/full-demo-audit-review.md` before merging. The primary handoff is the GitHub branch `codex/full-demo-audit`. The earlier local review bundle remains a snapshot from before publication: it contains a patch, manifest, audit/review documents and smoke evidence, excluding databases, keys and browser sessions. That patch was checked against a fresh local checkout and its changed files compared with the working copy. Do not apply the patch again after checking out the branch.

No known functional failure remains in the completed keyless automated runs. This is bounded evidence for those journeys; it does not establish that every possible input, browser, device or live provider is error-free. The next priority is teammate review plus first-turn microphone/provider testing on the actual recording device, before any merge/deploy.
