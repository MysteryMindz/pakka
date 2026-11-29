# Pakka Round 2: final build plan (backend / frontend split)

## Context
- Hackathon: Scaler x Wispr Flow "India Runs on Voice". The deadline is **extended past 2 Dec**; the plan
  assumes **10 working days**. Re-cut the days when the exact date is known.
- The full vision is the teammate's original **Pakka Round 2 plan** (B1–B13). The repo
  (`MysteryMindz/pakka`, `plan.md`) has built roughly a quarter of it. The safety core is strong
  (confirmation, staleness, audit, PDF), but the voice and language side is weak: **English only, no AI
  or speech service**, and fixed sentence patterns.
- Goal: build the voice-first parts judges score (languages, AI extraction, doctor dictation, bridge, care
  plan), split cleanly between a **Backend** and a **Frontend** developer working in parallel, and keep
  every `plan.md` safety rule and keyless startup.

## Ownership (avoid merge conflicts)
| Backend owns | Frontend owns |
| --- | --- |
| `product/src/domain/**`, `product/src/server/**`, `product/src/app/api/**` | `product/src/app/**` screens (not `api/`), new `product/src/components/**`, `globals.css` |
| `product/seed/**` (language packs, rooms, hospital info) | `product/tests/browser/**` (Playwright journeys) |
| `product/tests/{domain,server,http}/**` | Speech in the browser (mic, playback, voice fallback) |
| `.env.example`, provider adapters, `package.json` dependency changes | Visual design, accessibility, demo screens |

Shared: **`docs/api-contract.md`**. Each endpoint's request/response JSON is written there **before**
coding. Frontend builds against it from day 1 (with fake data until the backend lands); backend
tests against it.

Branches: `be/<slice>` and `fe/<slice>`; small PRs to `main`; CI (`.github/workflows/verify.yml`)
must pass. Never commit `product/data/`, `.env` or real patient details.

## Non-negotiable rules (from plan.md and A6)
- An AI provider is **optional**. With no keys, the current rule-based code is the fallback, and a
  "Demo mode, no AI keys" banner shows. CI runs keyless.
- AI output is only a **proposal**: it's validated against a schema, keeps the exact source words, and
  is confirmed by a human. A doctor must confirm before any dose, number, drug name or negation reaches
  a patient. Medicine names and numbers are inserted verbatim, never machine-translated.
- Clinical playback in a language needs a **human-reviewed** pack (`status: "reviewed"`); draft packs
  show a "draft translation" label and are used only for non-clinical text.
- Corrections make dependent outputs stale (reuse `affectedOutputs` in `domain/commands.ts`).
- Teach-back result wording stays "key details repeated", never "understood". Scheme help says
  "desk will verify", never "approved".

---

## Phase 1, days 1–3: voice and language foundation

### Backend
1. **Provider adapters** in `product/src/server/adapters/`:
   - `ai/claude.ts` + `ai/mock.ts` behind one interface: `extractFields`, `translate`, `structureNotes`.
     Model `claude-sonnet-5-5` via `@anthropic-ai/sdk`; responses validated with `zod`; 8 s timeout;
     on failure use the mock and log an audit event. (Load the `claude-api` skill before writing it.)
   - `stt/sarvam.ts`, `tts/sarvam.ts`: used only when `SARVAM_API_KEY` is set.
   - `server/config.ts`: reads keys and reports which providers are on.
2. **Language registry and packs**: `domain/languages.ts` plus `seed/i18n/<code>.json` for **en, hi, ta
   only in the prototype** (te, bn, or drafts are parked in `seed/i18n/later/`; more languages come after the prototype). A pack holds questions, errors, read-back template,
   yes/no/sex/number words, duration units, danger phrases and instruction templates, with `status`/`reviewedBy`.
3. **`domain/language.ts`**: per-sentence detection (script range + pack markers + STT hint) and the
   B1 switch rule (≥3 words or explicit request; "ok/haan" never switches).
4. **Server-side registration turn**: move the form controller from the browser to the server.
   `domain/registration.ts` takes a pack, merges several fields from one sentence (AI or mock regex),
   and records `language` + exact words per field. Keep `hasDangerPhrase` per pack. Final submit stays
   `POST /api/registration` (adds `language`).
5. **Endpoints** (write in `docs/api-contract.md` first):
   - `GET /api/config` → `{ demoMode, providers: { ai, stt, tts } }`
   - `GET /api/languages` → `[{ code, bcp47, name, nativeName, status, speech: { stt, tts } }]`
   - `GET /api/i18n/[code]` → the pack's UI text
   - `POST /api/stt` (audio + `languageHint`) → `{ text, language }`; **501** when no Sarvam key
   - `GET /api/tts?text&lang` → `audio/mpeg`; **204** when no key
   - `POST /api/registration/turn` `{ sessionId?, language, exactText }` →
     `{ sessionId, fields, nextQuestion: { field, text }, language, switched, warning, readback }`

### Frontend
1. `components/LanguagePicker.tsx` (native names, review badge), `components/DemoBanner.tsx`
   (from `/api/config`).
2. `components/MicButton.tsx`: record → `/api/stt`; on 501 use browser `SpeechRecognition` with the
   language's `bcp47`; typing always available; show recognised words to review before sending.
3. `components/Speak.ts`: `/api/tts` → audio; on 204 use `speechSynthesis` if a voice exists
   (`getVoices()`), otherwise text-only with a notice. Add an audio-unlock tap.
4. Rebuild `app/h/demo-ggh/register/workbench.tsx` on the turn API: live form panel (green rows,
   "from your words"), language switch message, read-back card, emergency screen.
5. Playwright: register fully in Hindi and Tamil (typed / simulated recognition); switch mid-way keeps fields.

**Phase 1 done when** a patient registers in 3+ languages by voice or typing, with no keys and with keys.

---

## Phase 2, days 4–6: doctor dictation, care plan, bridge (B5, B6, B11)

### Backend
1. **Multi-item care plan**: replace the single `care-instruction` fact with medicines, tests,
   warnings, avoid and follow-up items (B6 JSON shape), each a fact with exact source words, confirmed by
   the doctor through `applyFactCommand`. Update `publishOutput` and `askCareQuestion` in
   `server/visit-service.ts`.
2. **`structureNotes`**: Wispr Flow-dictated doctor notes → proposed items (AI or the widened rule
   parser in `domain/instructions.ts`: TDS/BD/OD, all number words, after/before food).
3. **Dose guard** (`domain/dose-guard.ts`): list every number, drug name, frequency, duration and negation
   for confirmation.
4. **Translation for playback**: template from a reviewed pack with verbatim slots; AI translation
   only for non-clinical sentences, shown to the doctor before it's spoken.
5. **Bridge turns**: `POST /api/visits/[id]/bridge` (speaker, language, exactText) → original +
   translation; stored with the visit. Teach-back compares per medicine using pack number/frequency
   words (`domain/teachback.ts`).
6. Care-plan Q&A over all items, per language; unanswerable questions saved (existing behaviour).

### Frontend
1. Doctor screen (`app/(demo)/doctor/[id]/`): Wispr Flow-friendly notes box → "Structure" → editable
   item list → dose-guard card → Confirm → Publish. Bridge panel with original + translation.
2. Patient screen (`app/(demo)/patient/[id]/`): "Talking with doctor" view, medicine cards (morning,
   afternoon and night icons, food, days, 🔊), tests, warnings, follow-up, ask-by-voice, teach-back in the
   chosen language.
3. Playwright: doctor dictates 2 medicines + 2 tests; patient hears the Hindi playback; a wrong
   frequency in teach-back is flagged; a doctor edit makes the playback stale.

---

## Phase 3, days 7–8: hospital flow (B2, B3, B4, B8, B9)

### Backend
- **B4 guide**: `domain/guide.ts` + `seed/rooms.json` (fictional, directions per language) → ordered
  lab/pharmacy/return steps from confirmed items only; new `patient_guide` output made stale by edits;
  `POST /api/visits/[id]/steps/advance`.
- **B3**: all 9 department rules in data; wait estimate = waiting ÷ doctors × average minutes, labelled synthetic.
- **B2**: hospital info answers per language (`seed/hospital-info.json`); unknown questions go to the help desk.
- **B9**: red-flag phrases per pack (labelled a limited phrase check).
- **B8** (if time allows): scheme guidance from `seed/schemes.json` with sources; result is always "desk will verify".

### Frontend
- Token screen: wait, room, directions, spoken once; steps page with "Where now?" / "I'm done" by voice
  and buttons; Ask page in every language; eligibility card.
- Playwright: 2 tests + 2 medicines → 3 ordered steps; voice commands advance them.

---

## Phase 4, days 9–10: submission (both)
- Demo script (cut-down Part G): Hindi/Tamil registration with a mid-way switch → red-flag cut → doctor
  dictates with **Wispr Flow** → dose guard → patient hears it in their language → teach-back
  difference → correction makes it stale → steps → desk PDF.
- **Backend:** deploy (Render, keyless plus optional keys), README run steps, `.env.example`, seed reset.
- **Frontend:** record the video (≤3:00, English subtitles), 12-slide PDF deck from Part H with the
  "real vs simulated" slide.

## Roadmap slide only (not built)
B7 phone line/simulator, B13 admin and QR posters, autopilot, logins and roles, B10 vitals, the rest of B12
(fever checklist, pre-auth, 7-day countdown), real Twilio, ABHA/PM-JAY integration.

**Cut order if behind:** B8, then Phase 3 extras (B2 languages beyond 3), then Tamil (keep en + hi), then the B5 live bridge (keep dictation + playback + teach-back). Never cut Phase 4.

## External dependencies (the user/team sets these up; never in git)
- `ANTHROPIC_API_KEY`, `SARVAM_API_KEY` in `product/.env.local`; the app must still work without them.
- A fluent reviewer per language before its pack is marked `reviewed`.

## Verification (every PR)
From `product/`: `npm test`, `npm run typecheck`, `npm run build`, `npm run test:e2e`
(`npx playwright install chrome` once); root `npm test`; `docker compose up --build` with **no keys**
→ `http://localhost:3000` works. Manually with keys: Chrome on a real phone speaking Hindi/Tamil, and
the doctor dictating with Wispr Flow.

## Execution: two Claude sessions
**This session = Backend. A second CLI session = Frontend.**

Two sessions in one folder would fight over the checked-out branch, so each gets its own working tree:
- Backend (this session): `c:\Users\muham\Wisper flow`, branch `be/phase1`.
- Frontend (other session): a git worktree at `c:\Users\muham\pakka-frontend`, branch `fe/phase1`.
  I create it with `git worktree add ..\pakka-frontend -b fe/phase1` after the contract commit, so it
  starts with the contract. The other CLI runs there and does `npm ci` in its own `product/`.

Steps for this session after approval:
1. Create branch `be/phase1`. Write `docs/round2-build-plan.md` (this plan), `docs/api-contract.md`
   (all Phase 1 endpoints with example JSON, including the no-key 501/204 cases), and
   `docs/frontend-handoff.md`: the frontend's ownership, the rules, its Phase 1 task list, how to fake the API
   until the backend merges, and how to pull backend changes (`git merge be/phase1` in its worktree).
2. **Commit those three docs locally** on `be/phase1` (no push), then create the frontend worktree from it.
3. Give you the exact first message to paste into the frontend CLI ("Read `docs/frontend-handoff.md`…").
4. Build backend Phase 1 in order: config + adapters (mock first, then Claude/Sarvam) → language registry
   + packs (en, hi, ta) → `language.ts` switch rule → server-side registration turn →
   endpoints. Tests for each; commit locally per step so the frontend can merge.
5. Contract changes are made only in `docs/api-contract.md`, committed, and noted for the frontend session.

Pushing to GitHub and opening PRs: only when you say so.
