# 🛠️ Pakka product: developer guide

> **New here? Start with the [main README](../README.md)**: what Pakka does, screenshots, setup, configuration and security.
> This page is for **developers working in `product/`**.

**Stack:** Next.js 16 (App Router) · React 19 · TypeScript 5.9 · Node.js 24.15+ (`node:sqlite`) · zod · Vitest · Playwright.

---

## ⚡ Everyday commands

Run from `product/`:

| Command | What it does |
| --- | --- |
| `npm ci` | Install the pinned dependencies |
| `npm run dev` | Dev server on <http://localhost:3000> (keyless, synthetic) |
| `npm run build` · `npm start` | Production build and server |
| `npm test` | Unit, service and HTTP tests (Vitest) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run test:e2e` | Browser tests in real Chrome (Playwright); first run `npx playwright install chrome` |
| `npm run create-user -- …` | Create the first admin, staff or a test patient (see the main README) |
| `npm run backup` · `npm run restore -- <file.pkb>` | Encrypted backup and restore |

**Before every pull request:** `npm test`, `npm run typecheck`, `npm run build`, `npm run test:e2e`, plus `npm test` at the
repository root. CI runs the same, keyless.

---

## 🧱 How the code is organised

```text
src/
├── app/            Pages and API routes
│   ├── (demo)/     doctor, patient, desk and case pages (route group; the URL has no "(demo)")
│   ├── h/demo-ggh/ kiosk: register, ask
│   ├── admin/ login/ account/ nurse/ token/ board/ phone/
│   └── api/        one folder per endpoint; thin: parse → guard → call a service → JSON
├── components/     Shared React UI (client components)
│   ├── care/       care plan, guide, questions, conversation, vitals, summary, scheme help
│   ├── content/    hospital-content editor
│   ├── claim/ phone/   claim case timeline, phone simulator
│   └── *.tsx       mic button, language picker, sign-in gate (StaffGate), consent, receipt…
├── lib/
│   ├── client/     browser-only: typed API clients (*-api.ts), speech (speak.ts), live updates
│   │               (use-live.ts), language (use-language.ts, patient-text.ts)
│   ├── page-guard.ts   server check for pages (role and own visit) before rendering
│   └── visit-id.ts     visit id shape checks (SYN-OPD-…, OPD-…, IPD-…)
├── domain/         Pure rules, no I/O: registration, dose guard, teach-back, guide, vitals,
│                   schemes, consent, languages, content validation…
└── server/         Services and storage: auth, sessions and audit, encryption (data-crypto),
                    SQLite stores, live events, housekeeping, real-mode checks, providers
                    (adapters/: Claude, Groq, Sarvam)
```

**Rule of thumb:** the **server owns every rule and permission**; `domain/` holds the rules as pure functions; screens only
show, speak and collect words. The browser never imports `domain/` or `server/` code at runtime (type-only imports are fine).

---

## 📏 Conventions that keep the app safe

- **Contracts first.** Every endpoint is described in `../docs/api-contract-*.md` before it is built. Change the contract in a
  commit starting `contract:`, then the code.
- **Role from the session, never the request.** API routes call the guards in `server/auth.ts`; pages call `guardPage()` from
  `lib/page-guard.ts`. Patients pass only for their own visit.
- **Writes are safe to repeat.** Send a fresh `actionId` (UUID) with every write, and `expectedRevision` where the contract
  asks; a `409` means someone else changed it, so re-read and show the new state.
- **Text comes from the language packs.** Patient-facing text uses `usePatientText()` / the pack keys in `seed/i18n/*.json`;
  never hard-code the language list (read `GET /api/languages`). Clinical labels use the **playback** language's pack.
- **Live updates:** `useLive(['visit:<id>'], refresh)` re-reads on change and keeps a 30-second safety refresh.
- **Fixed wording:** never "understood", "eligible", "approved" or "covered" in patient-facing results.
- **No secrets in git:** `.env.local`, `data/` and `tests/browser/.auth/` are ignored. Keep it that way.

---

## 🧪 Tests

| Folder | Runner | What it covers |
| --- | --- | --- |
| `tests/domain/` | Vitest | Pure rules: parsing, dose guard, teach-back, vitals ranges, scheme matching… |
| `tests/server/` | Vitest | Services and stores: auth, encryption, retention, erasure, backups, providers |
| `tests/http/` | Vitest | API routes against each contract, including guards and error codes |
| `tests/browser/` | Playwright | Every role's journey in real Chrome, phone-size layouts, **axe accessibility**, live updates |

**Browser tests** use their own database (`data/e2e/pakka-e2e.db`), create one test account per staff role in global setup,
and sign patients in with the ID and password from their registration slip. `PW_PORT` sets the port; with `CI` set they run on
`next start`. `PW_SCREENSHOTS=1 npx playwright test screenshots` regenerates the README screenshots.

---

## ➕ Adding things

- **A language:** add `seed/i18n/<code>.json` (every UI key, `status: "draft"` until a fluent reviewer checks it) and register
  it in `domain/languages.ts`. Screens pick it up from `GET /api/languages`.
- **A patient-facing string:** add the key to every pack in `seed/i18n/` and use `t('key')` from `usePatientText()`; keep an
  English fallback in `lib/client/patient-text.ts`.
- **An endpoint:** contract → domain function and tests → service → `app/api/.../route.ts` with the guard → typed client in
  `lib/client/` → screen → browser test.
- **Hospital content** (departments, rooms, answers, schemes) is **data, not code**: admins edit it in `/admin` → Hospital
  content. The shipped seed in `seed/content/` is fictional.

---

## 🗂️ More

- [Main README](../README.md) · [Build plan](../docs/round2-build-plan.md) · [Core runbook](docs/core-runbook.md)
- API contracts: [`../docs/`](../docs/)
