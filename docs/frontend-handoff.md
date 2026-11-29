# Frontend handoff: Pakka Round 2, Phase 1

You are the **frontend** session. A separate backend session is building the API at the same time.
Read these first, in this order:
1. `docs/round2-build-plan.md`: the whole plan (you own the "Frontend" parts).
2. `docs/api-contract.md`: the exact JSON you build against. **This is the source of truth.**
3. `plan.md`: the safety and truth rules (unchanged).
4. `product/AGENTS.md`: this is Next.js 16. Read the relevant guide in
   `product/node_modules/next/dist/docs/` before writing a page or component pattern you're unsure of.

## Where you work
- Folder: `c:\Users\muham\pakka-frontend` (a git worktree; the backend uses `c:\Users\muham\Wisper flow`).
- Branch: `fe/phase1`. Never switch this worktree to a `be/*` branch.
- First run: `cd product; npm ci`.
- Dev server: `npm run dev -- -p 3001` (the backend uses 3000).
- Playwright uses port 3100 by default and so would the backend. First change `product/playwright.config.ts`
  to read the port from `PW_PORT` (default 3100), then run your journeys with `$env:PW_PORT=3200; npm run test:e2e`.
- Use fictional people and data only.

## What you own (edit freely)
- `product/src/app/**` **except** `product/src/app/api/**`
- `product/src/components/**` (new), `product/src/lib/client/**` (new: browser-only helpers)
- `product/src/app/globals.css`, `product/playwright.config.ts`, `product/tests/browser/**`

## What you must not edit (backend owns these)
`product/src/domain/**`, `product/src/server/**`, `product/src/app/api/**`, `product/seed/**`,
`product/tests/{domain,server,http}/**`, `product/package.json` dependencies.
If you need a backend change or a new UI text key, **edit `docs/api-contract.md` only**, commit it with a
message starting `contract:`, and tell the user so they can pass it to the backend session.

## Rules you must keep
- Screens must work with **no API keys**: `/api/stt` returns 501 and `/api/tts` returns 204 in that
  case. Fall back to browser speech, then typing. Typing is always available.
- A recognised transcript is a proposal: show it in the text box so the patient can check or edit it before sending.
- Always show text as well as speaking it.
- Draft language packs (`status: "draft"`) get a visible `ui.draftBadge` label.
- Do not show "understood", "approved" or "eligible". Keep the existing safety wording.
- The browser must no longer import `@/domain/registration`; the server owns the form now (contract §6).

## Phase 1 tasks (in order)
1. **API client** `product/src/lib/client/api.ts`: typed functions for every contract endpoint, plus
   a fake mode (`NEXT_PUBLIC_FAKE_API=1`) that returns fixture JSON copied from the contract examples.
   Use it until the backend's endpoints are merged into your branch.
2. **`components/DemoBanner.tsx`**: from `GET /api/config`.
3. **`components/LanguagePicker.tsx`**: from `GET /api/languages`; shows `nativeName` + English name +
   draft badge; remembers the choice (localStorage); loads `GET /api/i18n/[code]`.
4. **`components/MicButton.tsx`**:
   - tap to start/stop; record with `MediaRecorder` → `POST /api/stt`;
   - on 501/502 use `SpeechRecognition` with `bcp47`;
   - if neither works, show `ui.micUnavailable` and focus the text box;
   - the result goes into the text box for review; it is not sent automatically.
5. **`lib/client/speak.ts`**: `GET /api/tts` → play the wav; on 204/502 use `speechSynthesis` with a
   voice matching `bcp47` (wait for `voiceschanged`); if there's no voice, return "text-only" and the
   caller shows `ui.voiceUnavailable`. Add an audio-unlock on the first tap.
6. **Rebuild `/h/demo-ggh/register`** (`product/src/app/h/demo-ggh/register/`) on `POST /api/registration/turn`:
   - question card (spoken);
   - mic + text box + send;
   - a live form panel with 7 rows: green when filled, highlighted when in `filledThisTurn`, tap a row to
     see "From your words: …";
   - a language-switch toast (`ui.switchedTo`);
   - an error line;
   - an emergency screen on `warning`;
   - a read-back card ("Yes, correct" → `POST /api/registration` with `sessionId`; "Change something" →
     pick a field → next send includes `field`);
   - the token result. Keep the existing synthetic-data acknowledgment.
7. **Playwright** (`tests/browser/registration.spec.ts`; update the old test, which used the browser-side
   form): register fully in Hindi and in Tamil by typing; switch language mid-way and check the filled
   fields stay; the danger phrase shows the emergency screen; a correction changes one field only.

**Done when** the register page works in fake mode and, after merging the backend, against the real API
with no keys; `npm run typecheck`, `npm run build` and your Playwright journeys pass.

## Getting backend changes
In your worktree: `git merge be/phase1` (the backend commits locally as it finishes each step). Resolve
conflicts only in files you own; if a backend-owned file conflicts, stop and tell the user.
Don't push or open pull requests unless the user asks.
