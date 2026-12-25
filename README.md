# Pakka

Patients can register in English, Hindi or Tamil by speaking or typing. Hospital staff review the details, prepare care plans and check claim documents.

[**Open live demo**](https://pakka-demo.onrender.com/) · [Voice registration](https://pakka-demo.onrender.com/h/demo-ggh/register?device=own)

> **Project status:** Synthetic hospital demonstration only. Simulated ABHA and claim rules; no clinical or real-patient deployment validation.

**Follow a fictional visit**  
Start with a made-up name and details in voice registration. Compare the transcript with the form before confirming it, then switch to the staff view to see what still needs review.

![Illustrative Pakka workflow: Register: Voice / typing → Review: Staff confirmation → Guide: Care plan & records → Prepare: Claim checklist](docs/portfolio-flow.svg)

<sub>Animated workflow illustration; not a recording or performance result.</sub>

<div align="center">

### **Your hospital visit, in your own language: spoken, checked, and never guessed.**

**Pakka** (पक्का, "sure, confirmed") lets patients in Indian public hospitals **register, fill hospital forms, understand
their care plan and find their way by voice**, in **English, हिन्दी or தமிழ்**. Doctors dictate and **check every medicine
name and number against their own words** before the patient hears it. The Ayushman Mitra desk sees **exactly which claim
evidence is still missing**. Staff talk to one **voice agent** that remembers the case, confirms by a spoken *"haan"*, speaks
urgent alerts first, runs ward rounds hands-free and prints any record, and with the patient's consent a doctor can see their
**records from other hospitals through ABHA** (simulated).

[![Verify Pakka](https://github.com/MysteryMindz/pakka/actions/workflows/verify.yml/badge.svg)](https://github.com/MysteryMindz/pakka/actions/workflows/verify.yml)
![Next.js 16](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs)
![React 19](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TypeScript 5.9](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)
![Node.js 24](https://img.shields.io/badge/Node.js-24.15+-5FA04E?logo=nodedotjs&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-node%3Asqlite-003B57?logo=sqlite&logoColor=white)
![Languages](https://img.shields.io/badge/languages-English%20·%20हिन्दी%20·%20தமிழ்-1F3D2B)
![Voice](https://img.shields.io/badge/voice-hands--free-7C3AED)
![Accessibility](https://img.shields.io/badge/accessibility-axe%20WCAG%202.1%20AA-0C5D3C)

**Built for the Scaler × Wispr Flow hackathon "India Runs on Voice".**

</div>

<table align="center">
<tr>
<td align="center" width="50%">

### 🌐 Try the live demo

**[pakka-demo.onrender.com](https://pakka-demo.onrender.com/)**

<img src="docs/images/qr-live-demo.svg" alt="QR code: opens the Pakka live demo" width="170">

Scan with a phone camera to open Pakka.

</td>
<td align="center" width="50%">

### 🎤 Register by voice on your phone

**[Open voice registration](https://pakka-demo.onrender.com/h/demo-ggh/register?device=own)**

<img src="docs/images/qr-register-on-phone.svg" alt="QR code: opens voice registration on your own phone" width="170">

The same QR code the hospital prints at its entrance.

</td>
</tr>
</table>

> [!IMPORTANT]
> **Everything is fictional.** Pakka runs in _synthetic mode_ by default: fictional patients, hospital, schemes and claim
> rules. **Do not enter real patient details.** The free demo server sleeps when idle (the first visit can take about a
> minute) and starts fresh after each restart.

### 🔐 Demo logins (live demo)

Sign in at **[pakka-demo.onrender.com/login](https://pakka-demo.onrender.com/login)**. Request synthetic staff access privately from the project maintainers. Do not share account credentials in public documentation.

| Role | Try this |
| --- | --- |
| Doctor | Confirm the claim details and dictate a care plan |
| Nurse | Voice admission form and consent assistance |
| Ayushman desk | Claim checklist, documents and care team |
| Admin | Accounts, hospital content, audit and entrance QR poster |

Patients need no login: scan the 🎤 QR code above. Everything is fictional, and the demo resets itself after each restart.

**The demo starts with work on every screen**, so nothing is empty on a first visit:

| Where | What is waiting |
| --- | --- |
| Doctor worklist, nurse queue, token board | **Four of today's patients**, registered in their own words: सुनीता शर्मा (Hindi, *"बावन"* → 52), முருகன் (Tamil, *"நாற்பத்தைந்து"* → 45), Ravi Kumar and Anita Rao (English) |
| Nurse and doctor alerts | **One urgent vitals alert**: Ravi Kumar, *"BP 150 by 95, pulse 112, SpO2 89"* |
| Claim desk `/desk/SYN-IPD-001` | The doctor's spoken stent size (*"3.0 by 28 mm"*) **saved but not confirmed** (amber), the stent label **missing** (red), and a task in the doctor's inbox to confirm |
| Admission form `/forms/admission/SYN-IPD-002` | *About you* and *Contact* answered in Hindi (कमला देवी, 66, son अर्जुन); **health and scheme are left for you to speak** |

---

## 📖 How to use Pakka, step by step

**New to Pakka? Follow these steps in order. Use Chrome, allow the microphone when asked, and remember: everything is fictional.**

| **Step** | **Who** | **Where to go** | **What to do** | **What you will see** |
| :---: | --- | --- | --- | --- |
| **1** | **Anyone** | **The home page** | **Read "What is Pakka" and "Why Pakka". Use the ☰ menu on a small screen.** | **What Pakka does, with real screens from the demo** |
| **2** | **Patient** | **Scan the 🎤 QR code, or open `/h/demo-ggh/register`** | **Pick English, हिन्दी or தமிழ், accept the consent, tap 🎤 once, then just answer each question aloud** | **Pakka reads each question, listens by itself and fills the form. You check everything, then get a token, a patient ID and a password** |
| **3** | **Patient** | **`/login` with the ID and password from step 2** | **Open "My visit"** | **Your token, your care plan with 🔊 Listen buttons, medicine reminders, and any request to see your records** |
| **3½** | **Doctor, nurse, desk or admin** | **Sign in → "Today" (the first menu item)** | **Read what needs you now, then work down the lists** | **Everything done and still to do for your role, in one place; each line opens the screen where you do it** |
| **4** | **Nurse / desk** | **Sign in → "Queue and alerts"** | **Find the new token. Open it to record vitals: say "BP 150 by 95, pulse 112"** | **The patient in the queue; readings checked; an urgent reading alerts the doctor and is read aloud** |
| **5** | **Any staff** | **The ✦ Pakka assistant button, or press Alt+P** | **Speak a request: "What is missing on IPD-001?", "read my tasks", "BP 150 by 95 for IPD-002 and tell the doctor"** | **An answer from the record, or cards ready to do. Pakka reads each card back: say "haan" or tap to confirm, "no" to cancel** |
| **6** | **Doctor** | **Sign in → "My patients" → open a token** | **Read the summary, dictate the care plan (or type it), tick every medicine and number, then Publish** | **The patient hears the plan on their phone. Nothing is saved until you confirm it** |
| **7** | **Doctor** | **"Voice rounds"** | **Press Start rounds and say "next", "repeat", "open" or "stop"** | **Each of today's patients read aloud, hands-free** |
| **8** | **Nurse / desk** | **A patient's visit page → "ABHA health records"** | **Link the patient's ABHA, or create one with Aadhaar `2341 2341 2346` and OTP `123456` (demo)** | **The ABHA linked. Aadhaar is never stored** |
| **9** | **Doctor, then patient** | **Doctor: the same panel → "Ask the patient". Patient: their visit page, or "🔊 Ask the patient here"** | **The patient says "haan" (yes) or "nahi" (no)** | **Only after a yes, the doctor sees past records from other hospitals (fictional), for the hours chosen. The patient can withdraw** |
| **10** | **Ayushman desk** | **Sign in → "Claim desk" (`/desk/SYN-IPD-001`)** | **Check what is red (missing), amber (needs review) and green (confirmed)** | **Exactly what the claim still needs. Nothing is ever "approved" by Pakka** |
| **10½** | **Doctor, nurse or desk** | **🕘 History on a case page** | **Open the tabs: Timeline, Visits, Vitals, Care plans, Tasks and documents** | **Every visit of this patient here, linked by account and ABHA, and what happened in each** |
| **11** | **Any staff** | **The 🖨 Print menu on a case page, or say "IPD-001 ka care plan print karo"** | **Check the printout, then press Print** | **A clean A4 page with who printed it and when. Every print is recorded** |
| **12** | **Desk + anyone** | **`/board` (token board)** | **Turn on announcements, then ask the assistant "call next GM"** | **The next token is called aloud in English, Hindi and Tamil** |
| **13** | **Any staff** | **"Voice log"** | **Look at today's requests** | **What Pakka heard, what it prepared, and whether it was confirmed by voice or tap** |

**Three rules to remember:**

1. **Pakka prepares; a person decides.** Nothing that changes a record happens without your tap or your spoken "haan".
2. **Nothing is guessed.** If an answer is unclear, Pakka leaves it empty and asks again.
3. **While you speak, your words appear at the bottom of the screen.** Check them before they are sent.

---

## 🏁 Hackathon submission

| Requirement | How Pakka meets it |
| --- | --- |
| 📂 **Public code on GitHub** | This repository |
| 🐳 **One-command start** | `docker compose up --build` from the repository root ([`docker-compose.yml`](docker-compose.yml)); configure synthetic account access using the setup instructions ([details](#-run-it-yourself)) |
| 🔌 **App on a port** | **<http://localhost:3000>** (`ports: - "3000:3000"`) shows Pakka's home page, not a default server page |
| 🔑 **Starts without secret keys** | Yes. Without keys, Pakka uses its built-in rules and the browser's speech; `GET /api/config` shows which optional providers are on |
| 📄 **`.env.example`, no `.env` needed** | [`.env.example`](.env.example) in the repository root (and [`product/.env.example`](product/.env.example) for running without Docker), with empty placeholders; the app starts without any `.env` file |
| ✍️ **Our own code** | Built during the hackathon: voice registration, voice forms, claim desk, tasks, care team, the Pakka voice agent (memory, spoken confirmation, Hindi/Hinglish/Tamil commands, reminders, handover, search), spoken alerts and token calls, voice rounds, follow-up calls, ABHA consent (simulated), printing, the voice log, the "Today" dashboard, patient history, English-first names for staff, AI fallback (see [project structure](#-project-structure)) |
| 🎬 **Demo video (≤ 3 min)** | _Link coming soon_ |
| 🌐 **Live link (optional)** | **[pakka-demo.onrender.com](https://pakka-demo.onrender.com/)** |

**What Pakka depends on, and what happens if it gets costly or stops working:**

| Service | Used for | If it is costly, out of credits or down |
| --- | --- | --- |
| **Sarvam AI** | Indian-language speech; AI form filling | Rests 10 minutes, then retries. Meanwhile the **browser's speech** and the **next AI provider** take over |
| **Groq** / **Claude** | AI form filling and translation | The next provider, then **Pakka's own rules** (one field per answer) |
| **Browser speech** | Free fallback for speech | **Typing always works** |
| **Wispr Flow** | Doctor dictation | Separate app; the doctor can type or use any dictation |

No feature needs a key to start. Every AI answer is only a proposal checked against the patient's own words.

---

## 📑 Contents

- [📖 How to use Pakka, step by step](#-how-to-use-pakka-step-by-step)
- [🏁 Hackathon submission](#-hackathon-submission)
- [⚡ Try it in two minutes](#-try-it-in-two-minutes)
- [✨ What Pakka does](#-what-pakka-does)
- [🖼️ Screenshots](#️-screenshots)
- [🗣️ Voice: hands-free, in three languages](#️-voice-hands-free-in-three-languages)
- [📝 Hospital forms filled by voice](#-hospital-forms-filled-by-voice)
- [🏥 Ayushman claim desk](#-ayushman-claim-desk)
- [✦ Pakka assistant: a voice agent for staff](#-pakka-assistant-a-voice-agent-for-staff)
- [🔊 Pakka speaks first](#-pakka-speaks-first)
- [🩺 Voice rounds, bedside interpreter and follow-up calls](#-voice-rounds-bedside-interpreter-and-follow-up-calls)
- [🪪 ABHA health records (simulated)](#-abha-health-records-simulated)
- [🖨️ Printing](#️-printing)
- [📊 Voice log and impact](#-voice-log-and-impact)
- [🤝 Staff tasks and the care team](#-staff-tasks-and-the-care-team)
- [🛡️ Safety rules built into every screen](#️-safety-rules-built-into-every-screen)
- [👥 Who uses it and where](#-who-uses-it-and-where)
- [🧭 One visit, start to finish](#-one-visit-start-to-finish)
- [🏗️ How it is built](#️-how-it-is-built)
- [🤖 AI and speech providers](#-ai-and-speech-providers)
- [🎨 Design](#-design)
- [🧰 Tech stack](#-tech-stack)
- [🚀 Run it yourself](#-run-it-yourself)
- [👤 Accounts](#-accounts)
- [⚙️ Configuration](#️-configuration)
- [🔐 Data modes and real-patient readiness](#-data-modes-and-real-patient-readiness)
- [💾 Backups, retention and erasure](#-backups-retention-and-erasure)
- [🧪 Testing and quality](#-testing-and-quality)
- [📁 Project structure](#-project-structure)
- [📜 API contracts and documents](#-api-contracts-and-documents)
- [🎭 What is real and what is simulated](#-what-is-real-and-what-is-simulated)
- [🤝 Contributing](#-contributing)

---

## ⚡ Try it in two minutes

On your own local instance (<http://localhost:3000>), configure synthetic staff accounts with private passwords as described in [Accounts](#-accounts).

| # | Do this | You will see |
| :---: | --- | --- |
| 1 | Scan the **🎤 QR code** above, or open [voice registration](https://pakka-demo.onrender.com/h/demo-ggh/register?device=own). Pick **हिन्दी** or **தமிழ்**, accept the consent, tap 🎤 **once** and answer. | Pakka reads each question aloud, **listens by itself**, shows your words with *"Sending in 3…"* and fills the form live. Tap **✎ Edit** on any answer to change it; **Submit** unlocks once all 7 are filled. A read-back comes before anything is saved. |
| 2 | Say *"I have chest pain"* at any point. | The form stops, shows the **emergency message** and raises a **nurse alert**. |
| 3 | Sign in as **`nurse`** and open `/forms/admission/SYN-IPD-002`. Tap **Start speaking**. | The **voice admission form**: next of kin, medicines, allergies and spoken consent. Say *"I think I'm allergic to penicillin"* and the field stays **empty and amber** until Pakka asks again. |
| 4 | Sign in as **`desk`** and open `/desk/SYN-IPD-001`. | The **claim checklist** for an illustrative angioplasty package: each item **red** (missing), **amber** (needs review) or **green** (doctor-confirmed). |
| 5 | Sign in as **`doctor`** and open `/tasks`. Say *"Send the missing stent detail for SYN-IPD-001 to the nurse"*. | A **task** with the exact recipient and message, shown **before** it is sent. |
| 6 | Click **✦ Pakka assistant** (or press **Alt+P**) on any staff screen and say *"What is missing on IPD-001?"*, then *"OK, send that to the nurse"*. | An answer from the record, then a task card that remembers the case. Pakka reads it back; say **"haan"** to send. |
| 7 | As **`nurse`**, say *"BP 150 by 95 for IPD-002 and tell the doctor"*, then *"95 nahi, 85"*. | Two cards from one sentence (vitals and a task), then the number corrected in both. |
| 8 | As **`nurse`**, open a token's visit page, link an ABHA (or create one with Aadhaar `2341 2341 2346`, OTP `123456`). As **`doctor`**, press **Ask the patient**; then **🔊 Ask the patient here** and say *"haan"*. | The doctor sees the patient's **records from other hospitals** (fictional), only after consent and only for the hours chosen. |
| 9 | As **`doctor`**, open **Voice rounds** and say *"next"*; on any case page press **🖨 Print**. | Each patient's summary read aloud, hands-free; a clean printout with who printed it and when. |

---

## ✨ What Pakka does

**The problem.** In a busy Indian public hospital, patients often can't read the forms, don't share the doctor's language, and
leave with a prescription they half understood. For a PM-JAY admission, the Ayushman Mitra chases signatures, implant
stickers and discharge papers across wards. Mistakes in a dose, an allergy or a claim document are easy to make and hard to catch.

| | Feature | What it means for people |
| :---: | --- | --- |
| 🎤 | **Voice registration, hands-free** | Patients answer **by voice or typing, in their language**. After one tap, Pakka reads each question and listens by itself. The words are shown with a **3-second countdown** (Stop cancels it), and a **read-back** comes before anything is saved. Any answer can be **edited** at any point, and **Submit** under the form issues the token once every field is filled. |
| 📝 | **Hospital forms by voice** | The **inpatient admission form** (next of kin, medicines, allergies, Ayushman card, consent) is filled by speaking. **Doubtful answers are left empty and asked again**, never guessed. Forms are data, so a new form is a new file. |
| ✍️ | **Spoken consent, witnessed** | The patient's **exact words** are kept, with a labelled machine translation, and a **nurse, doctor or desk staff member witnesses** it. The hospital's signed form is still required. |
| 🪪 | **Patient accounts** | Each patient gets an **ID (`P-` + 7 digits) and a temporary password** on the registration slip, and signs in on their own phone. |
| 👩‍⚕️ | **Doctor dictation with a dose check** | The doctor dictates, for example with **Wispr Flow**. Pakka proposes items and **highlights every drug name, number, frequency, duration, food timing and "do not"**. Nothing is saved until the doctor ticks each one. |
| 📋 | **A care plan the patient can hear** | Only **confirmed and published** items reach the patient: medicine cards, tests, warnings and the next visit, each with a **Listen** button. |
| 🔁 | **Teach-back** | The patient repeats the plan. The doctor sees *"Difference for doctor review: frequency"*, never "understood". |
| 🧭 | **Your steps today** | Lab, then pharmacy, then the next visit, with **rooms, floors and directions** in the patient's language. |
| 🏥 | **Ayushman claim desk** | **Package-specific checklists** (illustrative angioplasty, cataract and delivery rules): what the doctor confirmed, which documents are uploaded and reviewed, and what is still missing. Includes a **signed claim pack** whose record digest is checked again before export. |
| ✦ | **Pakka voice agent for staff** | Ask, command or follow up: *"What is missing on IPD-001?"* → *"send that to the nurse"* → *"make it urgent"*. It **remembers the case**, takes **several requests in one sentence**, corrects numbers (*"95 nahi, 85"*), and answers *"read my tasks"*, *"where is Sunita Sharma?"*, *"handover bana do"*. **Anything that changes a record is a card Pakka reads back: say "haan" or tap.** English, Hindi, Hinglish, Tamil and Tanglish; **Alt+P** from any screen. |
| 🔊 | **Pakka speaks first** | **Urgent alerts are read aloud** to nurses and doctors, **reminders** (*"remind me in 30 minutes…"*) are spoken when due, and the **token board announces each call** in English, Hindi and Tamil. |
| 🩺 | **Voice ward rounds** | Pakka reads each of today's patients from the record; the doctor says *"next"*, *"repeat"*, *"open"* or *"stop"* (agla, dobara, kholo; அடுத்து). |
| 🗣️ | **Bedside interpreter** | Doctor and patient sides of the conversation on one device. Translations reach the patient only after the doctor approves them; clinical sentences are never machine-translated. |
| 📞 | **Follow-up calls** | A simulated call a few days later asks three questions in the patient's language. Danger words alert the nurse at once; a summary task reaches the treating doctor. |
| 🪪 | **ABHA health records (simulated)** | Link the patient's ABHA (or create one with an Aadhaar OTP; **Aadhaar is never stored**). A doctor asks; the **patient says yes or no by voice** on their phone; records from other hospitals show **only for the hours they chose**, and they can withdraw. |
| 🖨️ | **Printing** | Care plan, visit summary, vitals chart, filled admission form, token slip, claim checklist, shift handover and audit log, each with who printed it and when. Say *"IPD-001 ka care plan print karo"*. **Every print is audited.** |
| 🕘 | **Patient history** | A **🕘 History** button on the doctor, nurse and desk case pages (and **My history** for patients) opens every visit of the patient here, linked by their account and ABHA, in tabs: **Timeline, Visits, Vitals, Care plans, Tasks and documents, Records consent**. Each role sees only what it may (the desk sees no vitals or alerts; a patient sees their visits and published plans). Say *"IPD-001 ki history dikhao"*. |
| 📋 | **"Today" dashboard for every staff role** | One page per role with **what needs you now** (urgent alerts, urgent tasks) and **done vs remaining**: patients seen, care plans to publish, vitals taken, forms and consents, tokens called, claim items open, desk reviews, tasks. Updates by itself. |
| 🔤 | **English first for staff** | Hindi and Tamil names and complaints show **in English first**, the patient's own words underneath, on the worklist, summary, rounds, alerts and dashboard. AI translation when available; otherwise Pakka spells names in English letters (सुनीता शर्मा → Sunita Sharma) and translates common symptoms from a word list, labelled, with no AI needed. |
| 📊 | **Voice log and impact** | Every request: what was heard, what Pakka prepared, and whether it was confirmed **by voice or by tap**, with **measured** times. |
| 💊 | **Medicine reminders and form help** | Patients hear *"time for your medicine"* and answer *"le li"*; while filling a form they can ask *"next of kin ka matlab kya hai?"* and get an explanation, never a filled answer. |
| 🤝 | **Staff tasks and automation** | *"Send this to the nurse"* becomes a task with the **exact recipient shown first**. The claim workflow **routes its next step automatically** to the assigned doctor or Mitra. |
| 🩺 | **Vitals by voice** | *"BP 150 by 95, pulse 112, SpO2 89"*: readings are checked and labelled against usual adult ranges (**never a diagnosis**), and an **urgent reading alerts the nurse**. |
| 💰 | **Help with treatment costs** | Three questions show which schemes **might apply**, with sources. **The desk checks the official portal; Pakka never decides eligibility.** |
| 📱 | **Entrance QR poster** | Admins print a poster whose QR code opens voice registration on the patient's own phone, with text in all three languages. |
| 📞 | **Phone simulator** | Registration by phone call (keypad and voice) through a browser simulator. **No real calls or SMS.** |
| ⚡ | **Live everywhere** | Queues, alerts, worklists, forms and patient screens **update the moment something changes**. |

---

## 🖼️ Screenshots

> All screenshots show **fictional data** in synthetic mode. Regenerate them from `product/` with
> `PW_SCREENSHOTS=1 npx playwright test screenshots`.

### 🧑 Patients

| | |
| :---: | :---: |
| **Home: the front door for patients and staff**<br>![Home page](docs/images/home.png) | **Registration in Hindi, with the live form filling in**<br>![Registration in Hindi](docs/images/register-hindi.png) |
| **Hands-free: the words, then "Sending in 3…" with Stop**<br>![Hands-free countdown](docs/images/hands-free.png) | **The slip: token, patient ID and temporary password**<br>![Registration receipt](docs/images/receipt.png) |
| **The patient's care plan: only what the doctor confirmed**<br>![Patient care plan](docs/images/patient-care-plan.png) | **Your steps today: lab, pharmacy, next visit**<br>![Patient steps](docs/images/patient-steps.png) |

### 📝 The voice admission form, on a phone

<table>
<tr>
<td align="center"><b>Start</b><br><img src="docs/images/form-start.png" alt="Admission form start screen" width="190"></td>
<td align="center"><b>Filled by voice</b><br><img src="docs/images/form-voice.png" alt="Next of kin filled from one sentence" width="190"></td>
<td align="center"><b>Not sure? Ask again</b><br><img src="docs/images/form-unsure.png" alt="A doubtful allergy left empty" width="190"></td>
<td align="center"><b>Consent in Hindi</b><br><img src="docs/images/form-consent-hindi.png" alt="Spoken consent with exact words" width="190"></td>
</tr>
</table>

<div align="center">

**What the desk, nurse and doctor see: patient-reported answers, consent and its witness**<br>
<img src="docs/images/form-staff-panel.png" alt="Admission form panel on the desk screen" width="720">

</div>

### 👩‍⚕️ Doctors and nurses

| | |
| :---: | :---: |
| **Dose check: every number highlighted in the doctor's words**<br>![Doctor dose guard](docs/images/doctor-dose-guard.png) | **An inpatient case, step by step**<br>![Doctor case page](docs/images/doctor-case.png) |
| **Vitals by voice: range labels, urgent reading flagged**<br>![Nurse vitals](docs/images/nurse-vitals.png) | **Before you see the patient: sources, no AI**<br>![Doctor summary](docs/images/doctor-summary.png) |

### 🏥 Claim desk, tasks and admin

| | |
| :---: | :---: |
| **Ayushman claim desk: what is confirmed, what is missing**<br>![Claim desk](docs/images/claim-desk.png) | **Tasks: the exact recipient and message before sending**<br>![Staff tasks](docs/images/tasks.png) |
| **Entrance QR poster in three languages**<br>![QR poster](docs/images/qr-poster.png) | **Admin: hospital content, draft → review → publish**<br>![Admin content](docs/images/admin-content.png) |
| **Phone call simulator: keypad and voice**<br>![Phone simulator](docs/images/phone-simulator.png) | **On a phone: token, wait estimate and where to go**<br><img src="docs/images/phone-token.png" alt="Token page on a phone" width="260"> |

---

## 🗣️ Voice: hands-free, in three languages

| Language | Code | Speech tag | Status of the text | Used for |
| --- | --- | --- | --- | --- |
| **English** | `en` | `en-IN` | ✅ Reviewed | Everything; the clinical playback language today |
| **हिन्दी Hindi** | `hi` | `hi-IN` | ✅ Reviewed by the Pakka team | Registration, forms, questions, guide, scheme help, every patient screen (medicine instructions in English for now) |
| **தமிழ் Tamil** | `ta` | `ta-IN` | ✅ Reviewed by the Pakka team | Same as Hindi |

**Hands-free (on by default, with a switch to turn it off):**

1. The patient taps 🎤 **once**; browsers allow the microphone only after a tap.
2. Pakka **reads each question aloud**, waits until it has finished speaking, then **listens by itself**.
3. Listening **stops on a pause**, so nobody taps Stop. **A live caption bar** at the bottom of the screen shows a sound meter
   and **the words as they are heard**, on every screen with a mic. With Sarvam speech, the browser's recogniser runs beside
   the recording only for this live preview; the final words still come from Sarvam.
4. The words appear with **"Sending in 3…"**. **Stop, or typing in the box, cancels it**, so a mishearing can still be caught.
5. **Confirmations always need a tap:** "Yes, correct", "That is right, next" and consent are never automatic.

Someone who types is never interrupted by the microphone: hands-free listens only while the patient is answering by voice.

```mermaid
flowchart LR
  A["🎤 Patient speaks"] --> B{"Sarvam speech<br/>available?"}
  B -- yes --> C["Sarvam speech-to-text<br/>(Indian languages)"]
  B -- "no key, or out of credits" --> D{"Browser recogniser<br/>for this language?"}
  D -- yes --> E["Browser speech recognition"]
  D -- no --> F["⌨️ Type instead"]
  C --> G["Words on screen<br/>3-second countdown, Stop to edit"]
  E --> G
  F --> G
  G --> H["Proposals checked against the words<br/>→ read-back → saved"]
```

- **Spoken replies** follow the same order: **Sarvam text-to-speech → the browser's voice → text only**. Text is always on
  screen too; audio is never the only channel.
- **Never hard-coded:** screens read the language list from `GET /api/languages` and the text from `GET /api/i18n/[code]`
  (packs in `product/seed/i18n/`). Adding a language means adding a pack.
- **Hindi and Tamil are reviewed** by fluent speakers on the Pakka team, so their screens carry no draft label. A language
  added later shows a draft label until someone reviews it.
- **Clinical playback needs a reviewed language _and_ its own medicine-instruction sentences.** Those sentences are reviewed
  in English today, so a Hindi or Tamil patient's care plan is read in English with a short notice saying so. In the demo,
  each medicine card also shows a **draft Hindi or Tamil sentence** built from fixed templates (no machine translation), with
  its own Listen button and a label saying the English line is the instruction. Medicine names and numbers are inserted
  verbatim, never translated.
- **The patient can switch language mid-way** ("Hindi mein bolo"), and filled answers are kept.

**How Pakka reads answers in Indian languages.** The rules work even without an AI key, and every AI proposal must be backed by them:

| Answer | Example | Read as |
| --- | --- | --- |
| Numbers in words, digits in any script | *"forty five"* · *"45"* · *"௪௫"* | 45 |
| **Hindi number words 0 to 99**, with common spellings | *"पैंतालीस"* · *"मेरी उम्र पैंतालीस साल है"* · *"छियासठ"* · *"पच्चीस दिन"* | 45 · 45 · 66 · 25 days |
| **Tamil compound numbers** | *"நாற்பத்தைந்து"* · *"நாற்பத்தி ஐந்து வயது"* · *"முப்பத்திரண்டு"* | 45 · 45 · 32 |
| **Everyday spoken Tamil** | *"மூணு நாளா"* · *"ரெண்டு வாரமா"* · *"ஆம்பள"* · *"பொம்பளை"* | 3 days · 2 weeks · male · female |
| **Tamil suffixes on a duration** | *"மூன்று நாட்களாக"* · *"இரண்டு மாதமாக"* · *"2 மாசமா"* | 3 days · 2 months · 2 months |
| A name after a lead-in | *"My name is Ramesh"* · *"मेरा नाम रमेश है"* · *"நான் முருகன்"* | Ramesh · रमेश · முருகன் |
| Doubt | *"maybe 45"* · *"शायद 45"* · *"சுமார் 45"* | **Refused and asked again** |

Every Hindi number from 0 to 99 is in the Hindi pack, and ड़ matches however the speech engine writes it. Tamil compound
numbers come from a short list of tens stems in the language pack (`words.numberStems`, for example
`"நாற்பத்த்": 40`), not from hard-coded words. Two answers are still refused on purpose, in every language: a mobile number
spoken with other words ("my number is …"), and a duration with no number ("since yesterday").

---

## 📝 Hospital forms filled by voice

Forms are **data** (`product/seed/forms/*.json`): sections, fields, a spoken question per field in every language, and a field
kind (name, age, phone, relationship, medicines, allergy, yes/no). **Every field of every form can be spoken or typed**, and a
new form is a new file rather than a new screen. The first form is the **inpatient admission form**.

```mermaid
flowchart LR
  Q["Pakka asks the section's question<br/>'Who should we contact about you?'"] --> S["Patient: 'My son Arjun.<br/>His number is 98410 23456.'"]
  S --> R["Rules and AI propose:<br/>Name Arjun · Son · 98410 23456<br/>each with the words it came from"]
  R --> C{"Every answer clear?"}
  C -- "doubtful, e.g. 'I think penicillin'" --> A["Field left empty, marked NOT SURE<br/>'Are you allergic to penicillin?'"]
  A --> S
  C -- yes --> P["'That is right, next'<br/>section saved"]
  P --> B["Read-back of the whole form"] --> K["Spoken consent<br/>exact words + staff witness"]
```

- **Never guesses.** Hedged words ("I think", "maybe", "or something", `शायद`, `அல்லது`) leave the field empty and **amber**.
  Pakka then asks a direct question. Saying "I don't know" saves **not known** where the form allows it, so a nurse checks it.
- **Every saved answer is checked on the server** against the words it came from; a value those words don't support is refused.
- **Heard answers are labelled "HEARD" in beige, never green.** Green is kept for what a doctor has confirmed.
- **Staff see a panel** on the desk, nurse and doctor case screens. It shows the status, each answer with its source words
  (marked **patient-reported, not confirmed by a doctor**), the consent and its witness, and every saved version.
- **Questions about the form get an explanation, never an answer.** *"Next of kin ka matlab kya hai?"*, *"why do you need my
  phone number?"* or *"இது என்ன?"* is explained from fixed text in the patient's language, then the question is asked again.
- **No Aadhaar number** is asked for or stored; the desk scans the Ayushman card.

---

## 🏥 Ayushman claim desk

For an inpatient case, the **Ayushman Mitra** chooses an **illustrative claim package**. Pakka then builds a checklist from that
package's rule (`product/seed/rules/`: angioplasty, cataract surgery, normal delivery).

| Status | Meaning |
| :---: | --- |
| 🟥 **Missing** | Not recorded or not uploaded yet |
| 🟨 **Needs review** | Heard or uploaded, waiting for the doctor (facts) or the desk (documents) |
| 🟩 **Confirmed** | **Only after the doctor confirms a clinical fact**, or the desk reviews an uploaded document |

- **A spoken answer can complete a doctor's note, but never replaces a document:** the stent sticker must be uploaded and reviewed.
- **Each package has its own claim details**, for example implant size, eye side and lens power, or mode of delivery and birth
  weight. Any change to one invalidates the signed claim pack.
- **The doctor signs off a record digest:** a fingerprint of the facts and documents. Export recomputes it and **refuses if
  anything changed** since sign-off.
- **Every rule is labelled "illustrative, not an official PM-JAY rule".** No approval prediction, no eligibility decision, and no
  government submission: the hospital still files through its own portal.

---

## ✦ Pakka assistant: a voice agent for staff

A **✦ Pakka assistant** button sits on every staff screen; **Alt+P** opens it and starts listening from anywhere. Speak (🎤) or
type what you want. Choose the language you speak with **EN · हि · த** in the panel.

### What it can do

| You say | The assistant |
| --- | --- |
| *"What is missing on IPD-001?"* · *"IPD-001 mein kya missing hai?"* · *"What is the claim status?"* (on a case) | **Answers from the record:** open checklist items, admission form status, treating doctor and Ayushman Mitra |
| *"Open the admission form for IPD-002"* · *"admission form kholo IPD-002 ka"* · *"Take me to the tasks"* | **Opens the page straight away** (see the pages below) |
| *"Send the missing stent detail for IPD-001 to the nurse, urgent"* · *"Create a task for the nurse to check the stent label on IPD 1"* | **Prepares a task** (exact recipient, message, case, priority): **tap "Send task"** |
| *"What is missing on GM-003?"* · *"BP 150 by 95 for GM-003"* | Knows **today's tokens** from the worklist and token board, as well as case ids like `IPD-001` |
| *"Send this for IPD-001 to Nurse Kavya"* (no Kavya on staff) | Says **"No staff member is named Kavya. Did you mean Demo nurse?"** rather than guessing who gets it |
| *"Send the stent question to the nurse"* (no case named) | Asks **"Which case is this for?"**. Every task belongs to a case. On a patient's page, that patient is the case |
| *"BP 150 by 95, pulse 112, SpO2 89 for IPD-002"* (nurse or doctor) | **Reads the vitals** with the same checks as the nurse screen: **tap "Save vitals"**. Urgent readings alert the nurse and doctor |
| *"Assign this case to me"* · *"I will take this case"* · *"Assign IPD-001 to Dr Meera"* | **Prepares the care-team change:** **tap "Assign"** |
| *"Fill the admission form for IPD-002"* | **Opens the form.** The patient speaks their own answers there |
| *"Can you edit a task?"* | Explains how tasks work: a sent task can't be edited; the sender cancels it (with a reason) and sends a new one; the recipient acknowledges and completes it |
| *"What can you do?"* · other questions about the case | Answers from what Pakka can do and from the case record, and says when it doesn't know (with an AI key; without one, it lists what it can do) |
| *"What is missing on IPD-001?"* → *"OK, send that to the nurse"* | **Remembers the case** and what it just said: the task carries the answer |
| *"make it urgent"* · *"95 nahi, 85"* · *"85 not 95"* · *"same for IPD-002"* · *"cancel that"* | **Changes the cards just prepared**, checked again like a new request |
| *"BP 150 by 95 for IPD-002 and tell the doctor"* · *"…aur doctor ko batao"* | **Several requests in one sentence:** a vitals card and a task quoting the readings |
| *"ai pee dee zero zero one"* · *"IPD one"* · *"IPD-009"* (no such case) | Reads case ids said as words; for a case that doesn't exist, asks *"Did you mean IPD-001?"* |
| *"read my tasks"* · *"mere pending kaam"* · *"any urgent alerts?"* | **Reads your open tasks** (urgent first) and the safety alerts waiting |
| *"Where is Sunita Sharma?"* · *"sunita kahan hai"* · *"which patients have SpO2 below 92"* · *"aaj ke urgent cases"* · *"who is waiting?"* | **Searches today's record**: room and status, latest readings, urgent cases, the queue |
| *"handover bana do"* · *"shift handover"* | A **spoken shift handover** built only from the record |
| *"remind me in 30 minutes to recheck BP for IPD-002"* · *"aadhe ghante baad yaad dilana"* | **A reminder** (a task to yourself) that Pakka speaks when it falls due |
| *"call next GM"* · *"token 14 ko bulao"* | Calls **only the token that is next**; the board announces it |
| *"mark the discharge summary received"* | **Refuses:** a document must be attached and reviewed; offers the claim desk |
| *"IPD-001 ka care plan print karo"* · *"print my handover"* · *"print this"* | **Opens the printout** with the print dialog ready (only what your role may see) |
| *"start rounds"* · *"start the interpreter for IPD-001"* · *"IPD-001 ke purane records dikhao"* | Opens **voice rounds**, the **bedside interpreter** or the **ABHA records** panel |

It understands **English, Hindi, Hinglish, Tamil and Tanglish**, typed or spoken. Even **without an AI key**, the built-in rules
know the command words: *kholo*, *dikhao*, *le chalo*, खोलो, दिखाओ, *thira*, திற, காட்டு to open a page; *bharo* / भरो / நிரப்பு
for a form; *nurse ko bhejo* / *doctor ko batao* / அனுப்பு for a task. Speech goes through **Sarvam** when a key is set
(Indian-language speech-to-text), otherwise the browser's own recognition.

**Hands-free confirmation.** After a spoken request, Pakka reads the prepared cards back **in a few words** (*"Save BP 135 by 88 for IPD-002, and message Demo doctor. Say yes to confirm, or no to cancel."*; the full cards stay on screen) and listens once, even if the audio could not play: *"yes"*, *"haan"*,
*"haan bhejo"*, *"சரி"* does it; *"no"*, *"nahi"*, *"rehne do"*, *"வேண்டாம்"* cancels it. A spoken yes is the same explicit
confirmation as the tap and goes through the same checks. **Talking over Pakka stops it** and starts listening.

### Pages it opens, by role

| Page | Doctor | Nurse | Desk | Admin |
| --- | :---: | :---: | :---: | :---: |
| Admission form for a case | ✓ | ✓ | ✓ | |
| Claim desk for a case | | | ✓ | ✓ |
| Doctor review for a case | ✓ | | | ✓ |
| Nurse case and vitals | ✓ | ✓ | | ✓ |
| Tasks (all, or for one case) | ✓ | ✓ | ✓ | ✓ |
| My patients (doctor worklist) | ✓ | | | ✓ |
| Queue and alerts | | ✓ | ✓ | ✓ |
| Accounts and audit · Entrance QR poster | | | | ✓ |
| Voice registration · Token board · Voice log | ✓ | ✓ | ✓ | ✓ |
| Voice rounds | ✓ | | | ✓ |
| Bedside interpreter · ABHA records for a case | ✓ | ✓ (records) | | |
| Printouts (by role: see [Printing](#️-printing)) | ✓ | ✓ | ✓ | ✓ |

### How it stays safe

- **It prepares; you decide.** Opening a page happens by itself, while a task, vitals, a reminder, a token call or an
  assignment takes **one tap or a spoken yes** after Pakka reads it back. Each goes through the same APIs and permission
  checks as the buttons.
- **Follow-ups are checked again.** What the screen remembers (the case, the last cards) is re-validated on the server like a
  new request; a case named out loud that does not exist is asked about, never swapped for another.
- **The rules back the AI up.** If the AI answers but prepares nothing usable, the rules prepare the task, vitals or
  assignment instead.
- **It can never** confirm a clinical fact, sign off a claim, witness consent, fill a patient's answers, give medical advice or
  predict approval. It offers to open the page where you do that yourself.
- **Every proposed action is checked** on the server: a real case, a real active staff member, and a page and change your
  role may make. Anything else is dropped, and the assistant says so.
- **Known commands never wait for the AI.** "What is missing", "open …", "send … to …", "create a task …", spoken vitals,
  "assign … to …" and questions about editing tasks are answered by Pakka's own rules first, so the AI can't invent an answer.
  The AI handles everything else, and it is told exactly what the assistant can and cannot do.
- **AI: Sarvam, then Groq, then rules.** Without any AI key, the rules above still work. With real patient data, nothing
  about a case is sent to an AI: only the rules run.

## 🔊 Pakka speaks first

| What | How it works |
| --- | --- |
| **Urgent alerts, read aloud** | A new danger-phrase or urgent-vitals alert is spoken to nurses and doctors on any staff screen (*"Urgent: vitals on IPD-002 need attention now"*), and shown with a link. A 🔊 switch turns speaking off for that device. |
| **Reminders** | *"Remind me in 30 minutes to recheck BP for IPD-002"* becomes a task to yourself with a due time; Pakka speaks it when it falls due. |
| **Token board announcements** | Turn on spoken announcements at `/board`: each call is read in **English, हिन्दी and தமிழ்** (*"Token GM 3, please go to Room 14"*), with a large "Now calling" banner. Token numbers only, never names. |
| **Medicine reminders (patients)** | Turned on by the patient on their care plan. At each dose time (from the doctor's pattern, never guessed) Pakka says it in their language and listens for *"le li"*, *"took it"*, *"எடுத்தேன்"*. Kept on the patient's phone. |

---

## 🩺 Voice rounds, bedside interpreter and follow-up calls

- **Voice ward rounds (`/doctor/rounds`).** Pakka reads each of today's patients (token, name, age, problem and the record-only
  summary) and listens: *"next"*, *"previous"*, *"repeat"*, *"open"*, *"stop"*, also *agla*, *dobara*, *kholo*, *band karo*,
  அடுத்து, மீண்டும், திற, நிறுத்து. *"Open"* goes to the doctor's page, where dictation and the care plan are.
- **Bedside interpreter (`/doctor/[case]?bedside=1`).** Both sides of the conversation bridge on one device, the patient's
  side in Hindi, Tamil or English. The bridge's rules are unchanged: the patient hears only translations the doctor approved,
  and clinical sentences (medicines, doses, numbers) are never machine-translated.
- **Follow-up calls (nurse visit page, simulated).** Three questions in the patient's language: medicines, new symptoms, other
  worries. Each answer is read by rules and kept in the patient's words; **danger words raise a nurse alert at once**; the end of
  the call sends a summary task to the treating doctor (or to the person who ran the call). No phone line is used.

---

## 🪪 ABHA health records (simulated)

India's health exchange (**ABDM**) links a patient's records across hospitals through their **ABHA** number, and every look at
another hospital's records needs the patient's consent. Pakka models that flow end to end, **clearly labelled as simulated**:

```mermaid
sequenceDiagram
  actor N as Nurse / desk
  actor D as Doctor
  participant K as Pakka
  actor P as Patient (phone)
  N->>K: Link ABHA, or create one with Aadhaar OTP (Aadhaar checked, then dropped)
  D->>K: Ask the patient: past visits, prescriptions, lab reports, allergies · for 1, 24 or 72 hours
  K-->>P: "Dr Meera would like to see your records… Do you allow this?" (in their language)
  P->>K: "haan, dikhao" (voice) or a tap
  K-->>D: Records from other hospitals (fictional) + earlier visits here with the same ABHA
  P->>K: Withdraw (any time)
  K-->>D: Access ends at once
```

- **The patient decides.** On their phone, by voice or tap. When they have no phone, another staff member can hold the
  device: Pakka reads the question aloud in their language and records their spoken words. **The doctor who asked can never
  answer for the patient.**
- **Only the person allowed, only until the time chosen.** A nurse who was not given consent is refused; a withdrawn or
  expired consent ends access at once. Every request, answer and view is in the audit log.
- **Aadhaar is never stored.** It is checked (12 digits, Verhoeff check digit) and dropped. Screens show the ABHA masked
  (`XX-XXXX-XXXX-1234`).
- **Simulated:** records come from fictional hospitals, made the same way every time from the ABHA number, and the demo OTP is
  `123456` (no SMS). A real connection needs the hospital registered and certified in the ABDM sandbox (`src/server/abdm-sim.ts`
  is the one file to replace).

---

## 🖨️ Printing

Every staff case page has a **🖨 Print** menu; each printout opens as a clean A4 page with the print dialog ready, and carries
the hospital, the case and token, **who printed it and when**, and a confidentiality footer. **Each role prints only what it can
already see, and every print (allowed or refused) is in the audit log.**

| Printout | Who | Path |
| --- | --- | --- |
| Care plan (with draft Hindi/Tamil lines in the demo) | Doctor, nurse, admin | `/print/care-plan/[case]` |
| Visit summary (record only, with sources) | Doctor, nurse, admin | `/print/summary/[case]` |
| Vitals chart (latest readings and every record) | Nurse, doctor, admin | `/print/vitals/[case]` |
| Filled admission form, consent and witness | Nurse, desk, doctor, admin | `/print/form/admission/[case]` |
| Token slip (no name, no password) | Desk, nurse, admin | `/print/token/[case]` |
| Claim checklist ("prepared", never "approved") | Desk, admin | `/print/claim/[case]` |
| Shift handover | All staff | `/print/handover` |
| Audit log (latest 150 events) | Admin | `/print/audit` |

Ctrl+P on any other page prints the page itself, without the menu, assistant or buttons.

---

## 📊 Voice log and impact

`/voice` lists every request to the assistant: **what was heard**, spoken or typed, in which language, what Pakka prepared,
and what happened to each card (**confirmed by voice or by tap**, or refused by a check). The tiles show today's **measured**
numbers: requests, cards done, median time from asking to done (voice and tap), share answered without AI, and requests per
hour. Staff see their own; an admin sees the hospital's. Heard words are encrypted at rest and erased with the visit.

---

## 🤝 Staff tasks and the care team

- **Tasks (`/tasks`):** say or type *"Send the missing stent detail for IPD-001 to the nurse"*. Pakka shows the **exact recipient,
  message and case before sending**. A task is a handoff only and **never changes a clinical record**.
- **Automatic next steps:** when the claim workflow needs someone, a doctor to confirm a detail or the desk to review a
  document, it creates the task by itself. Steps that are no longer needed are closed.
- **Care team:** each case can name one **treating doctor** and one **Ayushman Mitra**. Automatic handoffs go to them. When
  nobody is assigned, a handoff goes to the only active person in that role, and if there are several, Pakka asks rather than
  guessing. Every change is kept in the case's history.

---

## 🛡️ Safety rules built into every screen

> **Nothing is guessed. Nothing clinical reaches a patient without a doctor's confirmation.**

1. **AI and rules only _propose_.** Every proposal keeps the person's exact words and is checked against them on the server.
2. **Doubt means ask again.** A hedged answer is left empty and asked directly, never filled in.
3. **The doctor ticks every drug name, number, frequency, duration, food timing and "do not"** before anything is saved.
4. **Green means doctor-confirmed.** Patient answers, heard words and uploaded documents are never green until reviewed.
5. **A correction makes the old plan stale at once.** The patient sees "the doctor changed the plan", never old text.
6. **Consent keeps the exact words** and needs a staff witness; the hospital's signed form is still required.
7. **Teach-back never says "understood"**; scheme help never says "eligible", "approved" or "covered".
8. **Danger phrases stop the flow and alert a nurse**, at registration, in forms, in the steps guide and on the phone line.
9. **Claim rules are illustrative** and run only on synthetic `SYN-` cases in synthetic mode.
10. **Summaries are built from the record only, without AI**, with every line's source.

---

## 👥 Who uses it and where

**Everyone signs in on one page (`/login`).** The app shows who is signed in and in which role, with one fixed menu, and opens
**only that role's screens**. Pages are checked on the server before any patient data is shown.

| Role | Main screens | What they do there |
| --- | --- | --- |
| 🧑 **Patient** (no login) | `/h/demo-ggh/register` · `/h/demo-ggh/ask` · `/phone` · `/board` | Register by voice, ask the hospital, try the phone line, watch the token board |
| 🧑 **Patient** (signed in) | `/patient` · `/patient/[id]` · `/token/[id]` · `/forms/admission/[id]` | Care plan, Listen, teach-back, steps today, questions, token, **admission form** |
| 👩‍⚕️ **Doctor** | `/dashboard` · `/doctor` · `/doctor/rounds` · `/doctor/[id]` · `/tasks` · `/voice` | Worklist (a patient's own words, plus **"Said in Hindi/Tamil"** and an automatic **English** version when an AI key is set), summary, **dictation → dose check → confirm → publish**, claim details and sign-off, tasks |
| 👩‍🔬 **Nurse** | `/dashboard` · `/nurse` · `/nurse/visit/[id]` · `/forms/admission/[id]` · `/voice` | **Danger-phrase and urgent-vitals alerts** (read aloud), queue, **vitals by voice**, help with forms, **witness consent**, ABHA link and records, follow-up calls |
| 🗂️ **Ayushman desk** | `/dashboard` · `/desk/[id]` · `/nurse` · `/tasks` | **Claim package and checklist**, document review, care team, assisted registration, patient sign-in help, scheme checks |
| 🛠️ **Admin** | `/dashboard` · `/admin` · `/admin/poster` | Staff accounts, **hospital content**, access audit, **erase a visit**, **entrance QR poster** |

---

## 🧭 One visit, start to finish

```mermaid
sequenceDiagram
  autonumber
  actor P as Patient
  participant K as Pakka
  actor N as Nurse
  actor D as Doctor
  actor M as Ayushman desk
  P->>K: Scans the entrance QR code, registers by voice in Hindi
  K-->>P: Token + patient ID + temporary password
  N->>K: "BP 150 by 95, SpO2 89" (vitals by voice)
  K-->>N: Urgent reading → nurse alert
  D->>K: Dictates the plan (Wispr Flow)
  K-->>D: Proposed items + dose check (tick every number)
  D->>K: Confirm → Publish
  K-->>P: Care plan + Listen + "your steps today"
  Note over P,M: Admitted as an inpatient
  P->>K: Admission form by voice, spoken consent
  N->>K: Witnesses the consent
  M->>K: Chooses the claim package
  K-->>D: Automatic task: confirm the implant size
  D->>K: Confirms the fact, signs off the claim record
  M->>K: Reviews documents → exports the claim pack
```

---

## 🏗️ How it is built

```mermaid
flowchart TB
  subgraph Browser["🌐 Browser: phone, kiosk, staff PC"]
    UI["React 19 screens<br/>patient · doctor · nurse · desk · admin"]
    Speech["Mic, hands-free listening,<br/>playback, speech fallbacks"]
    Live["EventSource<br/>live updates"]
  end
  subgraph Server["🖥️ Next.js 16 server on Node 24"]
    API["API routes /api/*<br/>guarded by role and visit"]
    Auth["Sessions · roles · audit<br/>HttpOnly cookie, scrypt"]
    Domain["Domain rules<br/>parsing · forms · dose guard · claim rules · routing"]
  end
  DB[("🗄️ SQLite via node:sqlite<br/>patient data AES-256-GCM")]
  subgraph Optional["🔌 Optional providers: keyless works"]
    AI["AI: Claude → Sarvam → Groq<br/>proposals only, automatic fallback"]
    Sarvam["Sarvam speech-to-text / text-to-speech"]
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
  (no lost updates), and is **audited**: who, role, visit, action, time. **No patient text goes into the audit.**
- **History is append-only** for forms, claim packages, care-team changes and tasks: every version is kept.
- **Live updates carry no data**, only "this changed", so a screen can never see more than its normal endpoint allows.

---

## 🤖 AI and speech providers

**All optional: Pakka works with no keys at all**, on its own rules and the browser's speech. Keys live only in
`product/.env.local`, which git ignores.

**AI jobs:** filling several fields from one sentence (registration and forms), and translation proposals (the conversation
bridge, and the labelled translation of consent words).

```mermaid
flowchart LR
  T["Patient's words"] --> C1{"Claude key?"}
  C1 -- "yes, and it answers" --> OK["Proposals"]
  C1 -- "no, or it fails" --> C2{"Sarvam key?"}
  C2 -- "yes, and it answers" --> OK
  C2 -- "no credits / rate limit / error" --> C3{"Groq key?"}
  C3 -- "yes, and it answers" --> OK
  C3 -- "no, or it fails" --> RU["Built-in rules"]
  OK --> CH["Checked against the patient's words<br/>(doubt → ask again)"]
  RU --> CH
```

| Provider | Key | Used for |
| --- | --- | --- |
| **Claude** | `ANTHROPIC_API_KEY` | AI jobs (tried first) |
| **Sarvam AI** | `SARVAM_API_KEY` | **Speech** (speech-to-text and text-to-speech for Indian languages) **and** AI jobs (`sarvam-105b`) |
| **Groq** | `GROQ_API_KEY` | AI jobs (backup) |

- **Automatic fallback.** A failure, "no credits" or a rate limit moves on to the next provider within the same answer, and the
  rules take over when none works. `PAKKA_AI_PROVIDER` sets which one is tried first.
- **Resting.** A provider that is out of credits or rejects its key sits out for **10 minutes** (30 seconds after a rate limit).
  While **Sarvam speech** rests, screens use the browser's voice and recognition straight away, so **nobody has to repeat an answer**.
- **AI output is only a proposal**, checked against the patient's own words. **An AI never decides consent**, never confirms a
  clinical fact, and never fills a field the patient sounded unsure about.

| Without keys | With keys |
| --- | --- |
| One registration answer per question (rules) | Several fields from one sentence |
| Form answers read by rules | Rules, plus AI for what the rules miss |
| The conversation shows each side's own words | Translation proposals the doctor approves |
| Browser speech where available | Sarvam speech for Indian languages |

---

## 🎨 Design

Two colours do 90% of the work, and one accent marks the action to take:

| Role | Colour | Where |
| --- | --- | --- |
| **Forest** | `#1F3D2B` | Text, the menu, headings |
| **Beige / page** | `#E8DCC4` · `#F6F1E7` | Backgrounds, cards, "heard" labels |
| **Accent** | `#7C3AED` | **Only the one main action on each screen** ("Start speaking", "That is right, next") |
| **Status** | red `#A32D2D` · amber `#7A5600` · green `#0C5D3C` | Missing · needs review · **doctor-confirmed** |

Phone-first patient screens, large tap targets, one question at a time, and every page checked with **axe (WCAG 2.1 AA)**.

---

## 🧰 Tech stack

| Layer | Choice | Why |
| --- | --- | --- |
| **App** | **Next.js 16** (App Router) · **React 19** · **TypeScript 5.9** | Server-checked pages and API routes in one codebase |
| **Runtime** | **Node.js 24.15+** | Built-in `node:sqlite`; type stripping for the server scripts |
| **Database** | **SQLite** via `node:sqlite`, **AES-256-GCM** field encryption | One file, easy to back up; patient data sealed at rest |
| **Validation** | **zod 4** | Every AI reply and every template is schema-checked |
| **Documents** | **pdf-lib**, **qrcode** | Claim-pack PDF; entrance QR poster and the QR codes in this README |
| **AI (optional)** | **Claude**, **Sarvam** (`sarvam-105b`), **Groq** (`openai/gpt-oss-120b`) | Multi-field extraction and translation, with automatic fallback |
| **Speech (optional)** | **Sarvam AI** STT/TTS, otherwise the browser's Web Speech API | Indian-language speech |
| **Dictation** | **Wispr Flow** (a separate app) | The doctor dictates into the notes box |
| **Tests** | **Vitest 5**, **Playwright**, **@axe-core/playwright** | Unit, service and API tests; browser tests on real Chrome; accessibility |
| **Delivery** | **Docker** (`node:24.15-alpine`), **GitHub Actions**, **Render** | One-command start; CI on every push; the hosted demo |

---

## 🚀 Run it yourself

### Option A: Docker (one command, keyless, synthetic)

```sh
docker compose up --build
```

Open **<http://localhost:3000>**. No `.env` file or API key is required for the keyless synthetic mode. Configure the staff accounts privately as described under [Accounts](#-accounts); do not reuse demo passwords for real use.

| Role | Sees |
| --- | --- |
| Admin | Accounts, content, audit, entrance poster |
| Doctor | My patients, confirming answers |
| Nurse | Queue, alerts, vitals, forms |
| Desk | Queue, registration, claim checklist |

To change these or add optional AI and speech keys, copy [`.env.example`](.env.example) to `.env` next to
`docker-compose.yml`. Data lives in the `pakka_data` volume (`/app/data`). These demo logins are for synthetic mode only:
for real use, set your own password, put it behind an HTTPS reverse proxy and set `PAKKA_COOKIE_SECURE=1`.

### Option B: Node.js 24.15 or newer

```sh
cd product
npm ci
npm run dev
```

Open **<http://localhost:3000>**. **No API key is needed.** Add keys to `product/.env.local` for AI and Sarvam speech.

> [!TIP]
> **Voice on a phone needs `https://`**: browsers allow the microphone only on secure addresses. To try your own computer's
> copy from a phone, use an HTTPS tunnel and set `PAKKA_PUBLIC_URL` to it, so the entrance poster's QR code points there.

---

## 👤 Accounts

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

- **Other staff:** `--role doctor|nurse|desk|admin`. Admins then create staff in **`/admin`**.
- **Temporary passwords** never block sign-in. A reminder in the corner offers to change it, and the change is always available
  under **Change password**.
- **Patients** get an **ID (`P-` + 7 digits) and a temporary password when they register**. For a test patient on an existing
  visit: `npm run create-user -- --role patient --name "Ramesh Nayak" --visit <visit id>`.
- **Hosted, with no shell** (for example Render): set `PAKKA_BOOTSTRAP_ADMIN_USERNAME`, `PAKKA_BOOTSTRAP_ADMIN_PASSWORD`
  (10+ characters) and optionally `PAKKA_BOOTSTRAP_ADMIN_NAME`. At startup, only while no admin exists, Pakka creates that
  admin; the password is never logged. **Without a persistent disk, the database resets on every restart**, and the admin is
  created again.
- **Demo logins for judges** (synthetic mode only): also set `PAKKA_BOOTSTRAP_DEMO_STAFF=1`, and the `doctor`, `nurse` and
  `desk` logins are created at every start with the same password. Existing accounts are never changed.
- **Demo data** (synthetic mode only): whenever the demo logins or a bootstrap admin are set, startup adds the demo data
  above (today's patients, one alert, the claim answer and the half-filled form), so even an admin alone sees every screen
  filled. Where a demo login is missing, the admin stands in for it. Each part is added only while it is missing, through
  the same parsers and checks as a live patient's words.
- **Forgotten password?** The desk resets a patient's (shown once; their old sessions end), and an admin resets a staff member's.

---

## ⚙️ Configuration

Copy `product/.env.example` to **`product/.env.local`** and fill in only what you need. **Never commit real keys.**

| Variable | Default | What it does |
| --- | --- | --- |
| `PAKKA_DATA_MODE` | `synthetic` | `synthetic` = fictional data only. `real` = refused until every protection is in place |
| `PAKKA_DATA_KEY` | *(empty)* | 32 random bytes, base64. **Encrypts patient data at rest and every backup** |
| `PAKKA_RETENTION_DAYS` | *(empty)* | Days to keep visits (the hospital's records policy). **Required in real mode** |
| `PAKKA_COOKIE_SECURE` | *(empty)* | `1` when behind HTTPS. **Required in real mode** |
| `PAKKA_PUBLIC_URL` | *(empty)* | The https address printed as the QR code on the entrance poster (`/admin/poster`) |
| `PAKKA_DB_PATH` · `PAKKA_BACKUP_DIR` | `product/data/pakka.db` · `product/data/backups` | Database file and backup folder |
| `PAKKA_LIVE_INTERVAL_MS` | `2000` | How often live screens check for changes (20 to 60000 ms) |
| `PORT` | `3000` | The port the server listens on |
| `PAKKA_BOOTSTRAP_ADMIN_USERNAME` · `_PASSWORD` · `_NAME` | *(empty)* | First admin on a host without a shell |
| `PAKKA_BOOTSTRAP_DEMO_STAFF` | *(empty)* | `1`: also create `doctor`, `nurse` and `desk` demo logins and the demo patients and cases (synthetic mode only) |
| `PAKKA_AI_PROVIDER` | *(empty)* | `claude`, `sarvam` or `groq`: which configured provider to try first |
| `ANTHROPIC_API_KEY` · `PAKKA_AI_MODEL` | *(empty)* · `claude-sonnet-5-5` | Claude |
| `SARVAM_API_KEY` · `PAKKA_SARVAM_MODEL` | *(empty)* · `sarvam-105b` | Sarvam speech and AI |
| `GROQ_API_KEY` · `PAKKA_GROQ_MODEL` | *(empty)* · `openai/gpt-oss-120b` | Groq |

`GET /api/config` shows **which** providers are on, **never the keys**.

---

## 🔐 Data modes and real-patient readiness

`PAKKA_DATA_MODE=synthetic` **(the default)** is for fictional data only. Visit ids start with `SYN-`, and screens ask you to
confirm the data is fictional.

`PAKKA_DATA_MODE=real` **refuses to start until every protection is in place**, and prints exactly what is missing:

- `PAKKA_DATA_KEY` set (it encrypts patient data at rest and every backup);
- `PAKKA_RETENTION_DAYS` set, as the hospital's medical-records policy decides;
- `PAKKA_COOKIE_SECURE=1`: the server runs behind HTTPS;
- consent text approved by the hospital in every offered language;
- at least one active admin;
- the hospital's own content published for every kind, each approved by a second admin.

**Synthetic and real data never mix:** real visits use `OPD-`/`IPD-` ids.

```sh
# Making the data key
openssl rand -base64 32
# or, without OpenSSL:
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"
```

Keep it in a secret manager. **If the key is lost, the encrypted data and backups cannot be read.**

> [!WARNING]
> **Software alone cannot make Pakka ready for real patients.** The hospital must also publish its own content, approve the
> consent text, have **its own clinicians check the Hindi and Tamil text**, run Pakka behind HTTPS with disk encryption and
> tested off-server backups, and complete its own **data-protection review under India's DPDP Act**.

---

## 💾 Backups, retention and erasure

- **`npm run backup`** (from `product/`) takes a consistent snapshot, seals it with `PAKKA_DATA_KEY` (AES-256-GCM) and writes
  `pakka-backup-<time>.pkb`. **No unencrypted copy is left behind.**
- **`npm run restore -- <file.pkb>`** (server stopped) decrypts and checks the database before putting it in place; an existing
  database is kept unless you add `--force`, and is then moved aside, not deleted.
- **Every hour** the server removes abandoned registration drafts and phone calls, expired sessions and, when
  `PAKKA_RETENTION_DAYS` is set, older visits (audited as `visit.erased_by_retention`).
- **An admin can erase one visit, with a reason.** Erasing removes every row of that visit (forms, claim packages, tasks and care
  team included) and keeps only a record that it was erased.

---

## 🧪 Testing and quality

| What | Command (from `product/`) | Covers |
| --- | --- | --- |
| **Unit, service and API tests** | `npm test` | Parsing (including Hindi numbers 0 to 99, Tamil compound numbers and suffixes), forms and doubt handling, dose guard, claim rules and digest, routing, AI fallback, auth, encryption, every API contract; the voice agent (memory, corrections, joined requests, spoken yes/no, Hindi/Tamil commands, search, handover, reminders, token calls, printing by voice), the voice log, follow-up calls, form help, medicine sentences, ABHA consent and Aadhaar checks |
| **Type check** | `npm run typecheck` | The whole codebase |
| **Production build** | `npm run build` | |
| **Browser tests** | `npm run test:e2e` | Real Chrome: every role's journey, hands-free voice, the voice admission form, Hindi and Tamil, the safety rules, live updates, phone layouts |
| **Accessibility** | *(part of `test:e2e`)* | **axe, WCAG 2.1 A/AA**, on public, patient, form and staff screens |
| **README screenshots** | `PW_SCREENSHOTS=1 npx playwright test screenshots` | Regenerates `docs/images/` |

<details>
<summary><b>Browser-test details</b></summary>

- **First run:** `npx playwright install chrome`.
- Tests use **their own database** (`product/data/e2e/`, git-ignored) and one test account per staff role.
- **Voice without a microphone:** a stand-in for the browser's speech recogniser "hears" queued sentences, so the real mic
  button, hands-free listening and form logic run end to end (`tests/browser/fake-speech.ts`).
- `PW_PORT` sets the port. With `CI` set, the tests run on the **production server** after the build.
- `PW_AI=1` also runs the multi-field AI test when a key is set.

</details>

---

## 📁 Project structure

```text
pakka/
├── product/                    ← the Pakka app (Next.js)
│   ├── src/
│   │   ├── app/                ← pages (patient, forms, doctor, rounds, nurse, desk, tasks, voice log, print, admin, kiosk) and /api routes
│   │   ├── components/         ← shared UI: mic and live captions, voice form, assistant, claim checklist, care team, ABHA, print, landing…
│   │   ├── lib/client/         ← typed API clients, speech, live updates, language hooks (browser)
│   │   ├── domain/             ← rules: registration, forms and answer checks, dose guard, claim rules, languages…
│   │   └── server/             ← services, auth, encryption, storage, workflow automation, AI and speech providers
│   ├── seed/                   ← language packs, consent, forms, claim rules, sample (fictional) hospital content
│   ├── scripts/                ← create-user, backup, restore
│   └── tests/                  ← domain · server · http (Vitest) and browser (Playwright)
├── docs/                       ← API contracts, plans, README images and QR codes
├── Dockerfile · docker-compose.yml
└── server.mjs · public/ · tests/   ← the preserved original demo (see LEGACY.md)
```

---

## 📜 API contracts and documents

Frontend and backend were built against written contracts. **Each contract is the source of truth for its endpoints.**

| Contract | Covers |
| --- | --- |
| [`api-contract.md`](docs/api-contract.md) | Languages, packs, speech, registration turns |
| [`api-contract-forms.md`](docs/api-contract-forms.md) | **Voice forms:** proposals, saving, consent and witness |
| [`api-contract-phase2.md`](docs/api-contract-phase2.md) | Care plan, dose guard, playback, teach-back, conversation, questions |
| [`api-contract-auth.md`](docs/api-contract-auth.md) | Logins, roles, patient accounts, consent, audit, data modes, retention, backups |
| [`api-contract-claim-packages.md`](docs/api-contract-claim-packages.md) | **Claim packages**, checklists, sign-off digest |
| [`api-contract-claim-case.md`](docs/api-contract-claim-case.md) | Ayushman desk case tracker |
| [`api-contract-tasks.md`](docs/api-contract-tasks.md) | **Staff tasks** and automatic workflow handoffs |
| [`api-contract-care-team.md`](docs/api-contract-care-team.md) | **Care team:** treating doctor and Ayushman Mitra |
| [`api-contract-content.md`](docs/api-contract-content.md) | Hospital content: draft → publish, per-language review |
| [`api-contract-guide.md`](docs/api-contract-guide.md) | Your steps today, departments, multilingual answers |
| [`api-contract-vitals.md`](docs/api-contract-vitals.md) · [`api-contract-summary.md`](docs/api-contract-summary.md) | Vitals by voice, urgent alerts, pre-visit summary |
| [`api-contract-intake.md`](docs/api-contract-intake.md) | Assisted registration: who answered, who helped |
| [`api-contract-live.md`](docs/api-contract-live.md) | Live updates (`/api/events`) |
| [`api-contract-schemes.md`](docs/api-contract-schemes.md) · [`api-contract-phone.md`](docs/api-contract-phone.md) | Scheme help · phone registration simulator |
| [`api-contract-voice-agent.md`](docs/api-contract-voice-agent.md) | **Voice agent:** assistant memory and actions, voice log, reminders, follow-up calls, ABHA consent (simulated), printouts |

**More:** the [Round 2 final plan and status](docs/round2-final-plan.md), the [build plan](docs/round2-build-plan.md), the [product plan](plan.md), the
[system design](docs/superpowers/specs/2026-11-28-pakka-system-design.md), the [developer README](product/README.md) and the
[core runbook](product/docs/core-runbook.md).

<details>
<summary><b>The preserved original demo</b></summary>

The first single-page claims demo remains in `server.mjs` and `public/`. Run it with
`docker compose --profile legacy up --build legacy` on <http://localhost:3002>, or `npm start` from the repository root. Its
original instructions are in [LEGACY.md](LEGACY.md).

</details>

---

## 🎭 What is real and what is simulated

| ✅ Real and working | 🎭 Simulated or sample | 🗺️ Roadmap (not built) |
| --- | --- | --- |
| Voice registration in 3 languages, hands-free, consent, patient accounts | The hospital, rooms and departments (**fictional seed content**) | A real phone line and SMS gateway |
| Voice admission form, doubt handling, witnessed spoken consent, **form help** | Claim packages and rules (**illustrative**, labelled) | A real connection to the PM-JAY portal and **ABDM/ABHA** (sandbox registration and certification) |
| Doctor dictation, dose check, publish, stale on correction | Schemes (**fictional sample**, labelled) | Vitals from devices |
| Claim checklist, document review, sign-off digest, claim pack | The phone call and **follow-up calls** (**browser simulator**, no SMS) | Data-key rotation |
| Tasks, automatic handoffs, care team, **Pakka voice agent** (memory, spoken yes/no, corrections, search, handover, reminders, token calls) | **ABHA and records from other hospitals** (**simulated exchange**, fictional records, demo OTP) | Reviewed Hindi and Tamil medicine sentences (drafts in the demo today) |
| Vitals, urgent alerts **read aloud**, summary, live updates, AI fallback | | Push notifications for reminders (they work while the page is open) |
| **Voice rounds, bedside interpreter, token announcements, printing, voice log** | | |
| Logins, roles, audit, encryption, backups, erasure | | |

---

## 🤝 Contributing

- **Branches:** work on a branch (`feat/…`), never directly on `main`; open a pull request; **CI must pass**.
- **Never commit** `product/.env.local`, `product/data/`, test sessions (`tests/browser/.auth/`) or any real patient detail.
- **Contracts first:** change the contract in `docs/` with the code.
- **Safety wording is fixed:** never "understood", "eligible", "approved" or "covered" in patient-facing results, and nothing
  turns green until a doctor or the desk has confirmed it.

<div align="center">

**Pakka**: *spoken, checked, and never guessed.* 🩺

</div>
