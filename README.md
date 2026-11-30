<div align="center">

# 🩺 Pakka

### **Your hospital visit, in your own language: spoken, checked, and never guessed.**

**Pakka** (पक्का, "sure, confirmed") lets patients in Indian public hospitals **register, understand their care plan and find
their way by voice**, in **English, हिन्दी or தமிழ்**. Doctors dictate, **check every medicine name and number against their own
words**, and only then does the patient hear it.

[![Verify Pakka](https://github.com/MysteryMindz/pakka/actions/workflows/verify.yml/badge.svg)](https://github.com/MysteryMindz/pakka/actions/workflows/verify.yml)
![Next.js 16](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs)
![React 19](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TypeScript 5.9](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)
![Node.js 24](https://img.shields.io/badge/Node.js-24.15+-5FA04E?logo=nodedotjs&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-node%3Asqlite-003B57?logo=sqlite&logoColor=white)
![Languages](https://img.shields.io/badge/languages-English%20·%20हिन्दी%20·%20தமிழ்-144f40)
![Accessibility](https://img.shields.io/badge/accessibility-axe%20WCAG%202.1%20AA-7a4)

**Built for the Scaler × Wispr Flow hackathon "India Runs on Voice".**

</div>

> [!IMPORTANT]
> **Pakka runs in _synthetic mode_ by default: fictional patients, a fictional hospital, fictional schemes.**
> Do not enter real patient details. Real patients need the hospital's own approvals and protections first; see
> [Data modes and real-patient readiness](#-data-modes-and-real-patient-readiness).

---

## 📑 Contents

- [✨ What Pakka does](#-what-pakka-does)
- [🖼️ Screenshots](#️-screenshots)
- [👥 Who uses it and where](#-who-uses-it-and-where)
- [🗣️ Languages and voice](#️-languages-and-voice)
- [🛡️ Safety rules built into every screen](#️-safety-rules-built-into-every-screen)
- [🧭 One visit, start to finish](#-one-visit-start-to-finish)
- [🏗️ How it is built](#️-how-it-is-built)
- [🧰 Tech stack](#-tech-stack)
- [🚀 Quick start](#-quick-start)
- [👤 Accounts: the first admin, staff and patients](#-accounts-the-first-admin-staff-and-patients)
- [⚙️ Configuration](#️-configuration)
- [🔐 Data modes and real-patient readiness](#-data-modes-and-real-patient-readiness)
- [💾 Backups, retention and erasure](#-backups-retention-and-erasure)
- [🤖 Optional AI and speech providers](#-optional-ai-and-speech-providers)
- [🧪 Testing and quality](#-testing-and-quality)
- [📁 Project structure](#-project-structure)
- [📜 API contracts and more documents](#-api-contracts-and-more-documents)
- [🎭 What is real and what is simulated](#-what-is-real-and-what-is-simulated)
- [🤝 Contributing](#-contributing)

---

## ✨ What Pakka does

**The problem.** In a busy Indian OPD, patients often can't read the registration form, don't share the doctor's language, and
leave with a prescription they half understood. Mistakes in a dose, a frequency or a "do not" are easy to make and hard to catch.

**What Pakka does about it:**

| | Feature | What it means for people |
| --- | --- | --- |
| 🎤 | **Voice registration** | Patients answer one question at a time **by voice or typing, in their language**. Every answer is shown back before it is saved. A **danger phrase** ("chest pain") stops the form and **alerts a nurse**. |
| 🪪 | **Patient accounts** | Each patient gets an **ID (`P-` + 7 digits) and a temporary password** on the registration slip, and signs in on their own phone. |
| 👩‍⚕️ | **Doctor dictation with a dose check** | The doctor dictates (for example with **Wispr Flow**) in English, Hindi or Tamil. Pakka proposes items and **highlights every drug name, number, frequency, duration, food timing and "do not"** in the doctor's own words. Nothing is saved until the doctor ticks each one. |
| 📋 | **Care plan the patient can hear** | Only **confirmed and published** items reach the patient: medicine cards with morning/afternoon/night markers, tests, warnings and the next visit, with **Listen** buttons. |
| 🔁 | **Teach-back** | The patient repeats the plan in their own words. The doctor sees **"Difference for doctor review: frequency"**, never "understood". |
| 🧭 | **Your steps today** | Lab first, then pharmacy, then the next visit, with **rooms, floors and directions** in the patient's language. "I'm done" and "Where now?" work **by voice or button**. |
| ❓ | **Ask the hospital and ask about your plan** | Answers come **only** from the hospital's published information and the confirmed plan. Everything else is **saved for the doctor**. |
| 💬 | **Doctor–patient conversation** | Each side speaks its own language. **Clinical words are never machine-translated**: they go into the care plan instead. |
| 🩺 | **Vitals by voice** | "BP 150 by 95, pulse 112, SpO2 89": readings are checked, labelled against usual adult ranges (**never a diagnosis**), and an **urgent reading alerts the nurse**. |
| 📝 | **Before you see the patient** | A summary for the doctor **built from the record only (no AI)**, each line with its source. |
| 💰 | **Help with treatment costs** | Three questions show which schemes **might apply**, with sources. **The desk checks the official portal; Pakka never decides eligibility.** |
| 🏥 | **Hospital content editor** | Admins publish the hospital's own departments, rooms, directions, Ask answers and schemes: **draft → review per language → publish**, with second-admin approval in real mode. |
| 📞 | **Phone simulator** | Registration by phone call (keypad and voice) through a browser simulator, shaped like a telephony webhook. **No real calls or SMS.** |
| ⚡ | **Live everywhere** | Boards, queues, alerts, worklists and patient screens **update the moment something changes**. |

---

## 🖼️ Screenshots

> All screenshots show **fictional data** in synthetic mode. Regenerate them from `product/` with
> `PW_SCREENSHOTS=1 npx playwright test screenshots`.

| | |
| :---: | :---: |
| **Home: the front door for patients and staff**<br>![Home page](docs/images/home.png) | **Registration in Hindi, with the live form filling in**<br>![Registration in Hindi](docs/images/register-hindi.png) |
| **The slip: token, patient ID and temporary password**<br>![Registration receipt](docs/images/receipt.png) | **Dose check: every number highlighted in the doctor's words**<br>![Doctor dose guard](docs/images/doctor-dose-guard.png) |
| **The patient's care plan: only what the doctor confirmed**<br>![Patient care plan](docs/images/patient-care-plan.png) | **Your steps today: lab, pharmacy, next visit**<br>![Patient steps](docs/images/patient-steps.png) |
| **Vitals by voice: range labels, urgent reading flagged**<br>![Nurse vitals](docs/images/nurse-vitals.png) | **Before you see the patient: sources, no AI**<br>![Doctor summary](docs/images/doctor-summary.png) |
| **Admin: hospital content, draft → review → publish**<br>![Admin content](docs/images/admin-content.png) | **Phone call simulator: keypad and voice**<br>![Phone simulator](docs/images/phone-simulator.png) |

<div align="center">

**On a phone: token, wait estimate and where to go**<br>
<img src="docs/images/phone-token.png" alt="Token page on a phone" width="300">

</div>

---

## 👥 Who uses it and where

**Everyone signs in on one page (`/login`)** with an ID and password. The app shows **who is signed in and in which role**, and
opens **only that role's screens**: pages are checked on the server before any patient data is shown.

| Role | Main screens | What they do there |
| --- | --- | --- |
| 🧑 **Patient** (no login needed) | `/h/demo-ggh/register` · `/h/demo-ggh/ask` · `/phone` · `/board` | Register by voice, ask the hospital, try the phone line, watch the token board |
| 🧑 **Patient** (signed in) | `/patient` · `/patient/[id]` · `/token/[id]` · `/account/password` | Care plan, Listen, teach-back, steps today, questions, conversation, scheme help, token and wait estimate |
| 👩‍⚕️ **Doctor** | `/doctor` · `/doctor/[id]` | Worklist (vitals flags, who answered), summary, vitals, **dictation → dose check → confirm → publish**, teach-back results, conversation, patient questions |
| 👩‍🔬 **Nurse** | `/nurse` · `/nurse/visit/[id]` | **Danger-phrase and urgent-vitals alerts**, queue (call next token), **vitals by voice** |
| 🗂️ **Registration desk** | `/nurse` · `/desk/[id]` | Queue, **assisted registration** (a relative answering), patient sign-in help (reset password, link a returning patient), **scheme portal checks**, Ayushman inpatient desk |
| 🛠️ **Admin** | `/admin` · `/admin/poster` | Staff accounts, **hospital content**, access audit, **erase a visit** (with a typed reason), entrance QR poster |

---

## 🗣️ Languages and voice

| Language | Code | Speech tag | Status of the text | Used for |
| --- | --- | --- | --- | --- |
| **English** | `en` | `en-IN` | ✅ Reviewed | Everything; the clinical playback language today |
| **हिन्दी Hindi** | `hi` | `hi-IN` | 📝 Draft, awaiting a fluent reviewer | Registration, questions, guide, scheme help, conversation, every patient screen |
| **தமிழ் Tamil** | `ta` | `ta-IN` | 📝 Draft, awaiting a fluent reviewer | Same as Hindi |

- **Never hard-coded:** screens read the list from `GET /api/languages` and the text from `GET /api/i18n/[code]` (language packs
  in `product/seed/i18n/`). Adding a language means adding a pack.
- **Draft text is always labelled** ("Translation not yet reviewed"). **Clinical playback is only ever in a _reviewed_
  language:** a Hindi patient hears their plan in English, with a calm "awaiting review" note, until Hindi is reviewed. Medicine
  names and numbers are **inserted verbatim, never translated**.
- **The patient can switch language mid-way** ("Hindi mein bolo", or a full sentence in Tamil). Filled answers are kept.
- **The page tells the browser which language it is in** (`<html lang>`), so screen readers pronounce Hindi and Tamil correctly.

**How speech works: three fallbacks, and typing always works.**

```mermaid
flowchart LR
  A["🎤 Patient speaks"] --> B{"Sarvam key set?"}
  B -- yes --> C["Server speech-to-text<br/>(Sarvam, Indian languages)"]
  B -- no --> D{"Browser recogniser<br/>for this language?"}
  D -- yes --> E["Browser SpeechRecognition"]
  D -- no --> F["⌨️ Type instead"]
  C --> G["Words shown in the box<br/>to check before sending"]
  E --> G
  F --> G
```

Spoken replies follow the same order: **Sarvam text-to-speech → the browser's voice → text only**, with a notice. **Text is
always on screen too**; audio is never the only channel. Doctors can dictate with **Wispr Flow** straight into the notes box.

---

## 🛡️ Safety rules built into every screen

> **Nothing is guessed. Nothing clinical reaches a patient without a doctor's confirmation.**

1. **AI and rules only _propose_.** Every proposal keeps the person's exact words and is checked against them on the server.
2. **The doctor ticks every drug name, number, frequency, duration, food timing and "do not"** before anything is saved.
3. **A correction makes the old plan stale at once.** The patient sees "the doctor changed the plan", never old text.
4. **Teach-back never says "understood"**: only "key details repeated" or "difference for doctor review".
5. **Range labels are not diagnoses.** Vitals ranges apply only to registered adults, and say so.
6. **Scheme help never says "eligible" or "approved".** The desk checks the official portal.
7. **Danger phrases stop the flow and alert a nurse**, at registration, in the steps guide and on the phone line.
8. **Summaries are built from the record only, no AI**, with every line's source.

---

## 🧭 One visit, start to finish

```mermaid
sequenceDiagram
  autonumber
  actor P as Patient
  participant K as Pakka
  actor N as Nurse / desk
  actor D as Doctor
  P->>K: Answers by voice in Hindi (consent first)
  K-->>P: Token + patient ID + temporary password
  N->>K: "BP 150 by 95, SpO2 89" (vitals by voice)
  K-->>N: Urgent reading → nurse alert
  D->>K: Reads the summary, dictates the plan (Wispr Flow)
  K-->>D: Proposed items + dose check (tick every number)
  D->>K: Confirm → Publish
  K-->>P: Care plan + Listen + "your steps today"
  P->>K: Teach-back in their own words
  K-->>D: "Difference for doctor review: frequency"
  D->>K: Corrects → plan stale until republished
  P->>K: "I'm done" / "Where now?" through lab and pharmacy
```

---

## 🏗️ How it is built

```mermaid
flowchart TB
  subgraph Browser["🌐 Browser: phone, kiosk, staff PC"]
    UI["React 19 screens<br/>patient · doctor · nurse · desk · admin"]
    Speech["Mic, playback,<br/>speech fallbacks"]
    Live["EventSource<br/>live updates"]
  end
  subgraph Server["🖥️ Next.js 16 server on Node 24"]
    API["API routes /api/*<br/>guarded by role and visit"]
    Auth["Sessions · roles · audit<br/>HttpOnly cookie, scrypt"]
    Domain["Domain rules<br/>parsing · dose guard · teach-back · routing"]
  end
  DB[("🗄️ SQLite via node:sqlite<br/>patient data AES-256-GCM")]
  subgraph Optional["🔌 Optional providers: keyless works"]
    AI["Claude or Groq<br/>proposals only"]
    Sarvam["Sarvam STT / TTS"]
  end
  UI <--> API
  Live <-- "change events, no data" --> API
  Speech --> API
  API --> Auth --> Domain --> DB
  Domain -. "checked proposals" .-> AI
  API -.-> Sarvam
```

- **The server owns the rules.** Screens show, speak and collect words; parsing, checks and permissions happen on the server.
- **Every write** checks the role from the session (never from the request), the `Origin` header (CSRF) and a revision number
  (no lost updates), and is **audited**: who, role, visit, action, time. **No patient text ever goes into the audit.**
- **Live updates carry no data**, only "this changed", so a screen can never see more than its normal endpoint allows.

---

## 🧰 Tech stack

| Layer | Choice | Why |
| --- | --- | --- |
| **App** | **Next.js 16.4** (App Router) · **React 19.3** · **TypeScript 5.9** | Server-checked pages and API routes in one codebase |
| **Runtime** | **Node.js 24.15+** | Built-in `node:sqlite`; type stripping for the server scripts |
| **Database** | **SQLite** via `node:sqlite`, **AES-256-GCM** field encryption | One file, easy to back up; patient data sealed at rest |
| **Validation** | **zod 4** | Every AI reply is schema-checked |
| **Documents** | **pdf-lib**, **qrcode** | Claim-pack PDF; entrance QR poster rendered in the browser |
| **AI (optional)** | **Claude** (`@anthropic-ai/sdk`) or **Groq** (`openai/gpt-oss-120b`) | Multi-field extraction, translation proposals |
| **Speech (optional)** | **Sarvam AI** STT/TTS, otherwise the browser's Web Speech API | Indian-language speech |
| **Dictation** | **Wispr Flow** (a separate app) | The doctor dictates into the notes box |
| **Tests** | **Vitest 5**, **Playwright 1.65**, **@axe-core/playwright** | Unit and service tests, browser tests on real Chrome, accessibility |
| **Delivery** | **Docker** (`node:24.15-alpine`), **GitHub Actions** | One-command start; CI on every push |

---

## 🚀 Quick start

### Option A: Docker (one command, keyless, synthetic)

```sh
docker compose up --build
```

Open **<http://localhost:3000>**. Data lives in the `pakka_data` volume (`/app/data`). Settings go in as environment variables
(`PAKKA_*`, keys). For real use, put it behind an HTTPS reverse proxy and set `PAKKA_COOKIE_SECURE=1`.

### Option B: Node.js 24.15 or newer

```sh
cd product
npm ci
npm run dev
```

Open **<http://localhost:3000>**. **No API key is needed**: without keys Pakka uses its built-in rules and the browser's speech.

> [!TIP]
> **To try every screen:** create an admin and a few staff accounts (next section), register a patient at
> `/h/demo-ggh/register`, then sign in as the doctor at `/login`. The slip shows the patient's ID and password; sign in with
> those in another browser to see the patient side.

---

## 👤 Accounts: the first admin, staff and patients

**There are no default passwords and no sign-up page.** Run from `product/`. The password comes from the environment or
standard input, **never a command-line argument**, so it stays out of shell history.

```powershell
# PowerShell
$env:PAKKA_NEW_PASSWORD = '...'; npm run create-user -- --username admin --name "Asha Admin" --role admin
```

```sh
# bash
PAKKA_NEW_PASSWORD='...' npm run create-user -- --username admin --name "Asha Admin" --role admin
```

- **Other staff:** `--role doctor|nurse|desk|admin`. Add `--must-change` to force a new password at first sign-in. Admins then
  create staff in **`/admin`**.
- **Patients** get an **ID (`P-` + 7 digits) and a temporary password when they register**. For a test patient on an existing
  visit: `npm run create-user -- --role patient --name "Ramesh Nayak" --visit <visit id>`.
- Use `--db <path>` to target another database file.
- **Hosted, with no shell** (for example a free Render instance): set `PAKKA_BOOTSTRAP_ADMIN_USERNAME` and
  `PAKKA_BOOTSTRAP_ADMIN_PASSWORD` (10+ characters) in the host's environment settings and redeploy. At startup, only while
  no admin exists, Pakka creates that admin; a new password is required at first sign-in, and the password is never
  logged. The admin then creates staff in **`/admin`**. Without a persistent disk, the database (and the accounts) is
  reset on every restart, and the admin is created again from these variables.
- **Forgotten password?** The desk resets a patient's (shown once; their old sessions end), and an admin resets a staff member's.

---

## ⚙️ Configuration

Copy `product/.env.example` to **`product/.env.local`** and fill in only what you need. **`.env.local` is ignored by git; never
commit real keys.**

| Variable | Default | What it does |
| --- | --- | --- |
| `PAKKA_DATA_MODE` | `synthetic` | `synthetic` = fictional data only. `real` = refused until every protection is in place |
| `PAKKA_DATA_KEY` | *(empty)* | 32 random bytes, base64. **Encrypts patient data at rest and every backup** |
| `PAKKA_RETENTION_DAYS` | *(empty)* | Days to keep visits (the hospital's records policy). **Required in real mode** |
| `PAKKA_COOKIE_SECURE` | *(empty)* | `1` when behind HTTPS. **Required in real mode** |
| `PAKKA_PUBLIC_URL` | *(empty)* | The https address printed as the QR code on the entrance poster (`/admin/poster`) |
| `PAKKA_DB_PATH` | `product/data/pakka.db` | Database file |
| `PAKKA_BACKUP_DIR` | `product/data/backups` | Where `npm run backup` writes |
| `ANTHROPIC_API_KEY` · `PAKKA_AI_MODEL` | *(empty)* · `claude-sonnet-5-5` | Optional Claude provider |
| `GROQ_API_KEY` · `PAKKA_GROQ_MODEL` | *(empty)* · `openai/gpt-oss-120b` | Optional Groq provider (used only without an Anthropic key) |
| `SARVAM_API_KEY` | *(empty)* | Optional server speech-to-text and text-to-speech |

`GET /api/config` shows **which** providers are on, **never the keys**.

---

## 🔐 Data modes and real-patient readiness

`PAKKA_DATA_MODE=synthetic` **(the default)** is for fictional data only. Visit ids start with `SYN-`, and screens ask you to
confirm the data is fictional.

`PAKKA_DATA_MODE=real` **refuses to start until every protection is in place**, and the server prints exactly what is missing:

- `PAKKA_DATA_KEY` set: 32 random bytes, base64. It encrypts patient data at rest and every backup.
- `PAKKA_RETENTION_DAYS` set, as the hospital's medical-records policy decides.
- `PAKKA_COOKIE_SECURE=1`: the server runs behind HTTPS.
- The consent text approved by the hospital in every offered language.
- At least one active admin account.
- The hospital's own content published for every kind (hospital information, departments, rooms, Ask answers and the scheme
  list), each approved by a second admin, not the one who wrote it.

**Synthetic and real data never mix:** real visits use `OPD-`/`IPD-` ids.

### 🔑 Making the data key

```sh
openssl rand -base64 32
# or, without OpenSSL:
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"
```

Keep it in a secret manager. **If the key is lost, the encrypted data and backups cannot be read.** There is no key-rotation
command yet.

> [!WARNING]
> **Software alone cannot make Pakka ready for real patients.** The hospital must also publish its own content, approve the
> consent text, have **a fluent clinician review the Hindi and Tamil text**, run Pakka behind HTTPS with disk encryption and
> daily off-server backups with tested restores, and complete its own **data-protection review under India's DPDP Act**.

---

## 💾 Backups, retention and erasure

**Backups are always encrypted.**

- `npm run backup` (from `product/`) takes a consistent snapshot of the live database, seals it with `PAKKA_DATA_KEY`
  (AES-256-GCM), and writes `pakka-backup-<time>.pkb` to `PAKKA_BACKUP_DIR` (default `product/data/backups`). Choose another
  folder with `npm run backup -- --out <folder>`. **No unencrypted copy is left behind.**
- Keep copies off the server, and **test a restore**.
- **Restore (stop the server first):** `npm run restore -- <file.pkb>`. It decrypts with the same `PAKKA_DATA_KEY` and checks
  the database's integrity before putting it in place.
- An existing database is kept unless you add `--force`; it is then moved aside as `.before-restore-<time>`, not deleted.
  `--to <path>` restores to another file.

**Housekeeping: every hour the server removes**

- abandoned registration drafts and unfinished phone calls (after 30 minutes);
- expired sessions and old login-failure records;
- when `PAKKA_RETENTION_DAYS` is set, visits older than that.

A visit removed for retention is recorded in the audit as `visit.erased_by_retention`. **An admin can also erase one visit, with a
reason** (Admin → *Erase a visit*). Erasing removes every row of that visit and keeps only a record that it was erased.

---

## 🤖 Optional AI and speech providers

**All optional: keyless works.** Keys live only in `product/.env.local`, which git ignores; never commit keys.

- **`ANTHROPIC_API_KEY` (Claude), or `GROQ_API_KEY` (Groq; used only when there is no Anthropic key, default model
  `openai/gpt-oss-120b`).** Either one does two things:
  - **fills several registration fields from one sentence** ("My name is Ramesh, I'm 45, fever for 3 days");
  - **proposes conversation translations**, which the doctor approves before anything reaches the patient.

  **AI output is only a proposal**, checked against the patient's own words. Any failure falls back to the rules.
- **`SARVAM_API_KEY`:** server speech-to-text and text-to-speech for Indian languages. Without it, the browser's speech is used,
  and **typing always works**.

| Without keys | With keys |
| --- | --- |
| One registration answer per question (rules) | Several fields from one sentence |
| The conversation shows each side's own words | Translation proposals the doctor approves |
| Browser speech where available | Sarvam speech for Indian languages |

---

## 🧪 Testing and quality

**Checks before a pull request:** from `product/`, run `npm test`, `npm run typecheck`, `npm run build` and `npm run test:e2e`,
plus `npm test` at the repository root (the preserved demo). CI runs the same, keyless, plus a container check.

| What | Command (from `product/`) | Covers |
| --- | --- | --- |
| **Unit and service tests** | `npm test` | Parsing, dose guard, teach-back, routing, auth, encryption, retention, every API contract |
| **Type check** | `npm run typecheck` | The whole codebase |
| **Production build** | `npm run build` | |
| **Browser tests** | `npm run test:e2e` | Real Chrome: every role's journey, Hindi and Tamil, the safety rules, live updates, phone-size layouts |
| **Accessibility** | *(part of `test:e2e`)* | **axe, WCAG 2.1 A/AA**, on public, patient and staff screens |
| **README screenshots** | `PW_SCREENSHOTS=1 npx playwright test screenshots` | Regenerates `docs/images/` |

<details>
<summary><b>Browser-test details</b></summary>

- **First run:** `npx playwright install chrome`.
- Tests use **their own database** (`product/data/e2e/pakka-e2e.db`, git-ignored). Global setup creates one test account per
  staff role and signs each in through the real login.
- `PW_PORT` sets the port (default 3100). In CI (`CI` set) the tests run on the **production server** (`next start`) after the
  build; locally they use the dev server.
- `PW_AI=1` also runs the multi-field AI test when a key is set.

</details>

---

## 📁 Project structure

```text
pakka/
├── product/                    ← the Pakka app (Next.js)
│   ├── src/
│   │   ├── app/                ← pages (patient, doctor, nurse, desk, admin, kiosk) and /api routes
│   │   ├── components/         ← shared UI: mic, language picker, care plan, guide, vitals, content editor…
│   │   ├── lib/client/         ← typed API clients, speech, live updates, language hooks (browser)
│   │   ├── domain/             ← rules: registration, dose guard, teach-back, languages, consent…
│   │   └── server/             ← services, auth, encryption, storage, providers (Claude/Groq/Sarvam)
│   ├── seed/                   ← language packs, consent texts, sample (fictional) hospital content, rules
│   ├── scripts/                ← create-user, backup, restore
│   └── tests/                  ← domain · server · http (Vitest) and browser (Playwright)
├── docs/                       ← API contracts, build plan, README screenshots
├── Dockerfile · docker-compose.yml
└── server.mjs · public/ · tests/   ← the preserved original demo (see LEGACY.md)
```

---

## 📜 API contracts and more documents

Frontend and backend were built in parallel against written contracts. **Each contract is the source of truth for its endpoints.**

| Contract | Covers |
| --- | --- |
| [`api-contract.md`](docs/api-contract.md) | Languages, packs, speech, registration turns |
| [`api-contract-phase2.md`](docs/api-contract-phase2.md) | Care plan, dose guard, playback, teach-back, conversation, questions |
| [`api-contract-auth.md`](docs/api-contract-auth.md) | Logins, roles, patient accounts, consent, audit, data modes, retention, backups |
| [`api-contract-content.md`](docs/api-contract-content.md) | Hospital content: draft → publish, per-language review |
| [`api-contract-guide.md`](docs/api-contract-guide.md) | Your steps today, departments, multilingual answers |
| [`api-contract-vitals.md`](docs/api-contract-vitals.md) | Vitals by voice |
| [`api-contract-intake.md`](docs/api-contract-intake.md) | Assisted registration: who answered, who helped |
| [`api-contract-summary.md`](docs/api-contract-summary.md) | Urgent vitals alert, pre-visit summary |
| [`api-contract-live.md`](docs/api-contract-live.md) | Live updates (`/api/events`) |
| [`api-contract-schemes.md`](docs/api-contract-schemes.md) | Scheme help |
| [`api-contract-phone.md`](docs/api-contract-phone.md) | Phone registration simulator |
| [`api-contract-claim-case.md`](docs/api-contract-claim-case.md) | Ayushman desk case tracker |

**More documents:** the [build plan](docs/round2-build-plan.md), the [product plan](plan.md), the
[system design](docs/superpowers/specs/2026-11-28-pakka-system-design.md), the [product README](product/README.md) (for
developers) and the [core runbook](product/docs/core-runbook.md).

<details>
<summary><b>The preserved original demo</b></summary>

The first single-page claims demo remains in `server.mjs` and `public/`. Run it with
`docker compose --profile legacy up --build legacy` on <http://localhost:3002>, or `npm start` from the repository root. Its
original instructions are in [LEGACY.md](LEGACY.md), and root `npm test` runs its tests.

</details>

---

## 🎭 What is real and what is simulated

| ✅ Real and working | 🎭 Simulated or sample | 🗺️ Roadmap (not built) |
| --- | --- | --- |
| Voice registration in 3 languages, consent, patient accounts | The hospital, its rooms and departments (**fictional seed content**) | A real phone line and SMS gateway |
| Doctor dictation, dose check, publish, stale on correction | Schemes and claim rules (**fictional sample**, labelled) | Connection to the PM-JAY / BIS portal and ABHA |
| Teach-back, steps guide, questions, conversation | The phone call (**browser simulator**, no SMS) | Vitals from devices |
| Vitals, urgent alerts, summary, live updates | Hindi and Tamil text (**drafts** until reviewed) | Data-key rotation |
| Logins, roles, audit, encryption, backups, erasure | | |

---

## 🤝 Contributing

- **Branches:** work on a branch (`fe/…`, `be/…`), never directly on `main`; open a pull request; **CI must pass**.
- **Never commit** `product/.env.local`, `product/data/`, test sessions (`tests/browser/.auth/`) or any real patient detail.
- **Contracts first:** change the contract in `docs/` before the code, in a commit that starts with `contract:`.
- **Safety wording is fixed:** never "understood", "eligible", "approved" or "covered" in patient-facing results.

<div align="center">

**Pakka**: *spoken, checked, and never guessed.* 🩺

</div>
