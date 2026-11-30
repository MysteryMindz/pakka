# Pakka Round 2: final plan and status

**Repository:** https://github.com/MysteryMindz/pakka
**Status, 29 November 2026:** Branch `fe/phase2` (commit `3a8b478`) holds all Round 2 work: backend and frontend, 59 commits on top of the collaborator handoff (`fa784d0`). It is pushed to GitHub, and a pull request into `main` is waiting to be opened and reviewed. Do not merge until CI passes.

This document replaces the build order in `plan.md` and `docs/round2-build-plan.md`. It keeps the teammate's original **Pakka Round 2 plan** (B1–B13) as the product vision, and records what changed, what is built, and what is left.

---

## 1. What changed from the earlier plans

| Earlier plan | Decision now | Why |
| --- | --- | --- |
| Hackathon demo, deadline Tue 2 Dec | **Deadline extended. Goal: a fully working app, ready for real hospital use** | User decision. Demo shortcuts are not acceptable. |
| Six demo languages | **English, Hindi and Tamil for the prototype.** Telugu, Bengali and Odia drafts are parked in `seed/i18n/later/` | Add more after the prototype. Each language is a data file, so this needs no code change. |
| One builder | **Backend and frontend built in parallel by two Claude sessions**, each in its own git worktree, agreeing through contract files in `docs/` | Avoids clashes; each side owns its files. |
| No AI or speech services | **Claude (extraction, translation) and Sarvam (Indian speech in and out) are optional.** With no keys, everything runs on rules and browser speech. | Keeps "starts without keys", with better voice when keys exist. |
| Patients open their visit by a private link plus the last 4 mobile digits | **Everyone signs in with an ID and password, patients included.** Patients get a patient ID and temporary password at registration and may change it. | User decision. One login page; the app shows who is signed in and enforces role permissions. |
| A demo case only (`SYN-IPD-001`) | **Every registered visit works end to end.** Real mode uses `OPD-`/`IPD-` ids; synthetic data keeps `SYN-`, and the two never mix. | Working app, not one demo case. |
| Real patient data "later" | **Security built now:** logins, roles, consent, audit, encryption at rest, retention, erasure, backups, and a real-data switch that refuses to start until everything is in place | Real patients are planned. |
| Ayushman desk claims for any case | **Claim pack stays synthetic-only** until official PM-JAY/CMCHIS package rules are loaded | The current rule is illustrative and would mislead with real patients. |

---

## 2. What is built

### Patient and clinical features (original B1–B13)
| Feature | State now | Still missing |
| --- | --- | --- |
| **B1** Voice registration | **Built.** Server-side, one question at a time, in en/hi/ta; language detection and mid-way switching (fields kept); hedge words refused; read-back with spaced digits; correction of one field. With a Claude key, one sentence can fill several fields (accepted only when the patient's own words back them). Sarvam speech optional. | Fluent review of hi/ta; more languages after the prototype |
| **B2** Ask the hospital | Partial: English answers from a fictional file | Hospital's own content (B13); hi/ta answers |
| **B3** Department, token, queue | Partial: token, staff call-next, name-free public board, 5 of 9 department rules | Wait estimate, all departments, directions, live push updates |
| **B4** Voice guide inside the hospital | Not built | Steps from the confirmed plan plus a room map |
| **B5** Doctor–patient bridge | **Built.** Turns in each side's language. Clinical doctor words are never machine-translated (withheld; put them in the care plan). Other translations are shown only after the doctor approves. Without keys, original words are shown. | Real-device testing |
| **B6** Care plan and memory | **Built.** Doctor dictation (Wispr Flow) is structured into medicines, tests, warnings, avoid items and follow-up. A dose guard marks every number, drug name and negation. Publish needs every item confirmed and complete; any correction makes playback stale. Playback is in English until a language pack is reviewed. Per-medicine repeat-back check ("key details repeated" / "difference for doctor review"). Patient questions answered only from the published plan, quoting the doctor. | hi/ta playback after review; questions in hi/ta |
| **B7** Phone registration | Not built | Simulator, then an authorised phone line |
| **B8** Scheme helper | Not built | Sourced rules; "desk will verify" wording |
| **B9** Red-flag safety | Built in en/hi/ta: stops the form and creates a nurse alert | Wider reviewed phrase list |
| **B10** Nurse view | Partial: queue, alerts, desk tools for patient accounts | Vitals by voice, assisted intake |
| **B11** Doctor view | **Built:** worklist of today's visits in queue order with care-plan state; care-plan screens | Richer patient card |
| **B12** Ayushman desk | Partial, synthetic-only: document upload/review, conflict block, versioned PDF | Official package rules, pre-auth, 7-day countdown |
| **B13** Admin | Partial: accounts, audit log, erase a visit, reset (synthetic only) | **Hospital content editing: departments, rooms, directions, hospital info** |

### Security and data protection (contract `docs/api-contract-auth.md`)
| Part | Built |
| --- | --- |
| A0 Data mode | `PAKKA_DATA_MODE=synthetic` (default) or `real`. Real mode refuses to start and lists exactly what is missing. |
| A1–A5 Logins | One login for everyone. Staff accounts are created by an admin only (no self-signup, no default passwords; first admin via a server command). scrypt passwords; HttpOnly SameSite=Strict session cookie (8 h, 30 min idle); lockout after 5 failures per account and 30 per network address; forced password change for admin-created staff. The last admin cannot be removed. |
| A6 Patient accounts | Patient ID `P-` + 7 digits and an 8-digit temporary password at registration (shown once). The patient may change it. The desk resets forgotten passwords and links returning patients. |
| Roles | Role always comes from the login, never from the request; an admin cannot act as a doctor; a patient reaches only their own visits. Every refusal is audited. |
| A7 Consent | Consent text in en/hi/ta (draft until the hospital approves it) before any registration starts; record kept with the visit; kiosk limit of 30 new registrations per device per hour. |
| A8 Audit | Append-only (the database refuses edits and deletes); logins, refusals and every visit access; no patient names or text. |
| A9 Page access | Every page is checked on the server before it renders. |
| A10 Protection | AES-256-GCM encryption at rest with `PAKKA_DATA_KEY` (visits, drafts, alerts, questions, bridge text, documents, names); hourly housekeeping; retention with `PAKKA_RETENTION_DAYS`; admin erasure with a reason and a non-identifying record; encrypted `npm run backup` / `npm run restore`. |

### Verified (commit `3a8b478`)
154 product unit and service tests, 5 legacy tests, typecheck and production build pass. 30 browser journeys pass (1 needs an AI key and is skipped). The whole backend test suite also passes with encryption switched on. GitHub CI result: pending.

---

## 3. Safety and truth rules (all still in force)
- Nothing is guessed: unsaid values stay blank; uncertain answers ("maybe", "about") are refused.
- The doctor confirms every care-plan item before anything reaches the patient; medicine names and numbers are inserted word for word, never translated.
- Clinical text reaches patients only in a **reviewed** language; Hindi and Tamil are drafts until a fluent speaker signs them off.
- Any correction makes dependent playback, repeat-back checks and answers stale; stale content is never shown.
- The repeat-back check never says "understood". The scheme helper will never say "approved".
- Speech never replaces a required document. OPD registration never creates a claim.
- Synthetic and real data never mix. Real mode starts only when every protection is in place.
- Commit no secrets, real patient details, `product/data/`, `.env*` files (except `.env.example`) or test sign-in files.

---

## 4. What is left, in order

1. **Review and merge this work.** Open the pull request `fe/phase2` → `main`, wait for CI, and have the team review it.
2. **B13: hospital content editing.** Departments (code, name, room, minutes per patient, doctors on duty), rooms and directions, and hospital answers, each versioned with a draft → approved → published step, per-language text with review status, admin only and audited. This is the **last code item blocking real mode**. Process: the frontend drafts `docs/api-contract-content.md`; the backend reviews and builds the server side.
3. **Hospital flow (Phase 3):** B4 voice guide, B3 wait estimates and all departments, B2 answers in hi/ta, B8 scheme guidance with sources.
4. **Staff tools:** B10 nurse vitals and assisted intake; live push updates to open screens.
5. **Ayushman desk for real cases (B12):** official, sourced package rules; pre-auth; 7-day countdown.
6. **Access channels:** B7 phone simulator, then an authorised phone line and SMS (needs a paid provider).
7. **More languages:** move Telugu, Bengali and Odia up from `seed/i18n/later/` after fluent review.
8. **Running it for real:** production hosting behind HTTPS, backups on a schedule with copies off the machine, monitoring.

### Real-patient go-live checklist
The server refuses `PAKKA_DATA_MODE=real` until every item in the "server checks" list below holds.
- [ ] Server checks: `PAKKA_DATA_KEY` set (in a secret store); `PAKKA_RETENTION_DAYS` set by the records policy; `PAKKA_COOKIE_SECURE=1` behind HTTPS; an active admin account; consent text approved in every offered language; hospital content loaded (B13).
- [ ] Hospital approval, including its data-protection review under the DPDP Act. The software cannot grant this.
- [ ] Fluent review of every patient-facing language pack.
- [ ] Disk encryption on the host, and a tested restore from backup.
- [ ] Official scheme package rules, before the Ayushman desk handles real claims.

---

## 5. Run it

```sh
cd product
npm ci
npm run dev            # http://localhost:3000
```
1. Create the first admin. The password comes from the environment, never a flag:
   `PAKKA_NEW_PASSWORD='…' npm run create-user -- --username admin --name "Your Name" --role admin`
2. Sign in at `/login`, then create staff accounts in `/admin`. Patients get their ID and password when they register at `/h/demo-ggh/register`.
3. Settings are in `product/.env.example`; copy it to `product/.env.local`. Every key is optional in synthetic mode.
4. Docker: `docker compose up --build` (keyless, synthetic).

Checks before any pull request:
```sh
npm test                         # repository root (legacy demo)
cd product && npm test && npm run typecheck && npm run build && npm run test:e2e
```

---

## 6. How the two sides work together
- **Backend** owns `src/domain`, `src/server`, `src/app/api`, `seed/`, backend tests, scripts and dependencies. **Frontend** owns screens, components, browser helpers, styles and browser journeys.
- Every interface is agreed in a contract file first: `docs/api-contract.md` (Phase 1), `docs/api-contract-phase2.md`, `docs/api-contract-auth.md`, and next `docs/api-contract-content.md`. The backend's wording wins on server behaviour.
- The backend works on `be/*`; the frontend merges it into `fe/*`. One combined pull request from the frontend branch goes to `main`, so CI runs with the current browser journeys.
- Nothing is pushed or merged without the user's go-ahead.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
