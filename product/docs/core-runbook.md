# Pakka core runbook

## Start

From the repository root, run `docker compose up --build`, then open `http://localhost:3000`. The default service builds the TypeScript product in `product/`. No `.env` or API key is required. The SQLite database persists in the `pakka_data` Docker volume.

For local development with Node.js 24.15+, run `npm ci` and `npm run dev` from `product/`. The local database is `product/data/pakka.db`. Do not use real patient data.

## Rehearse one synthetic case

1. Open `/case/SYN-IPD-001` and select **Reset synthetic case**. This resets only the fictional case.
2. In the doctor view, enter the exact instruction `Take DemoMed 10 mg, one tablet three times a day for two days.` Confirm its parsed details and publish it.
3. In the patient view, play the published English instruction or read its transcript. Repeat back `DemoMed 10 mg, one tablet twice a day for two days.` The doctor view should flag the frequency difference. Speech input can use Wispr Flow in a focused field when installed, supported browser recognition, or the typed fallback.
   Ask `How many days?` in the patient care-plan question box. Pakka should answer `two days` and show the exact doctor words. Ask `Which tablet after food?`; it should save the question without inventing a meal instruction. The doctor view lists that exact question. After the doctor edits the instruction, repeat `How many days?` before republication and confirm it is deferred rather than answered from stale text.
   For the explicit meal-timing path, correct the doctor instruction to `Take DemoMed 10 mg, one tablet twice a day for two days after food.`, confirm and publish it, then ask `Which tablet after food?` again. Pakka should answer from those new exact words. A `before food` question should still be deferred.
4. In the doctor view, enter `We placed a 3 by 18 mm stent.` and confirm the size.
5. At the desk, upload a **synthetic** PNG, JPEG, or PDF label. Review it with `3 by 28 mm`; the disagreement blocks readiness. The app cannot read or authenticate the label itself.
6. Back in the doctor view, enter `Correction: We placed a 3 by 28 mm stent.` Confirm it, then type a fictional name and registration number to acknowledge the prepared record.
7. At the desk, download the PDF. It must state the source words, versioned checks, file hash, and synthetic status. Edit the doctor size again; the old acknowledgment becomes stale and a new export is blocked. A previously downloaded PDF cannot be revoked.

The Playwright tests `tests/browser/core-journey.spec.ts` and `tests/browser/care-questions.spec.ts` exercise these cross-role paths with synthetic text and simulated recognition. They do not verify real audio, Wispr performance, translation, or clinical accuracy.

## Rehearse hospital arrival

1. Open `/h/demo-ggh/register`. Use the microphone if the browser supports recognition, or type the synthetic answers `Ramesh Nayak`, `45`, `male`, `98410 23456`, `Ganjam Odisha`, `Fever`, `3 days`. Spoken English digits such as “nine eight four one zero two three four five six” are also accepted for the mobile field.
2. Review the exact words under each field. Use **Change** to correct one field, then hear the read-back and confirm. The phone number is read digit by digit. The result is a synthetic OPD token, not a real hospital registration or claim.
3. Open `/nurse` in another tab and call the next `GM` token. The patient's token page updates; `/board` shows only the token and waiting count.
4. For the limited warning demo, start another registration and enter `I have chest pain` as the problem. The page blocks token issuance and directs the person to emergency staff. It also sends a synthetic alert to `/nurse`; acknowledge it there with a fictional nurse name. No automatic dispatch or diagnostic conclusion occurs. If delivery fails, the patient page says so and still directs them to emergency staff.
5. Open `/h/demo-ggh/ask` and ask `Where is the pharmacy?`. The answer comes from the versioned fictional hospital information file. Ask an unknown or clinical question and confirm the page refers it to staff instead of inventing an answer.

`POST /api/demo/reset-registrations` clears only synthetic OPD registrations, their demo queue, and demo safety alerts. The browser tests use it to get a repeatable token sequence.

## Reset and verify

Run `node scripts/reset-demo.mjs` from `product/` to reset a local server. Pass a local origin such as `http://127.0.0.1:3001` as an optional argument. The app also has a reset button.

From `product/`, run `npm test`, `npm run typecheck`, `npm run build`, and `npm run test:e2e`. From the repository root, `npm test` checks the preserved legacy demo. The Docker service can be checked with `docker compose up --build`, a fresh visit to `/`, and `docker compose down` / `up` to confirm the case persists in the volume.

## Limits and fallback

The checklist is illustrative and does not represent an official state-specific PM-JAY rule. No authenticated roles, AI model, government portal, phone, or hospital integration is active. The app must be used with fictional records only. The PDF currently supports Roman-script text; unsupported scripts return an explicit error.

The arrival and care-plan flows currently use English only. Browser speech APIs are optional and were simulated in tests; multilingual phrase review, real audio testing, authenticated staff, a real nurse alert delivery channel, and a real queue feed remain later work. The hospital information file is fictional and needs hospital staff review before any real deployment. The care-plan memory answers only a small set of question shapes from one published fictional instruction; other questions are saved for clinician review.

The previous single-page claims demo remains runnable with `docker compose --profile legacy up --build legacy` on port 3002, or with `npm start` at the repository root.
