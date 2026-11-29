# Pakka system design and staged product roadmap

**Status:** Historical design snapshot from 28 November. The current implementation and next tasks are recorded in [plan.md](../../../plan.md); the feature-status table below has not been kept in sync with later commits.
**Origin:** A friend supplied `C:\Users\PRK\Downloads\Pakka Round 2 plan.md` as the initial whole-hospital concept. This design preserves its patient, nurse, doctor, and Ayushman desk journeys. The shared evidence model, versioned handoffs, and order of delivery below are our proposed refinements, not claims that the friend specified them.
**Scope decision:** Build the full Pakka system through successive working releases. Start with the core voice and verified handoff, then add the remaining hospital services. There is no assumed completion date in this product roadmap.

## 1. Purpose and promise

Pakka is a voice-led companion for people navigating an Indian hospital in a language they can speak comfortably. It helps staff turn spoken information into a reviewed record, helps patients hear and repeat confirmed instructions, and helps a claims desk prepare evidence for an eligible inpatient case. It does not diagnose, prescribe, decide scheme eligibility, submit a government claim, or guarantee care or reimbursement.

The product's differentiator is **a correction that travels**: every important fact retains its source and confirmation state; a change invalidates only the patient instructions, staff handoff, or claim preparation that depended on the old version. A judge should be able to see an error caught and corrected across roles, not merely visit separate screens.

### Goals

- Give patients a spoken path through registration, finding a department, understanding instructions, and returning to those instructions later. The target language packs from the friend's plan are English, Tamil, Hindi, Telugu, Odia, and Bengali; each must be reviewed before a clinical-language claim is made.
- Let staff dictate into focused fields with Wispr Flow while Pakka extracts proposed facts, asks precise questions, and requires human confirmation.
- Keep a durable, source-linked record across patient, nurse, doctor, and desk views.
- Separate **clinical instructions** from **claim evidence**. A speech answer cannot replace an actual document.
- Make the keyless synthetic demo useful and honest; add real speech and service adapters without making keys necessary for startup.
- Permit new languages, checklists, channels, and hospital workflows without rewriting the core visit model.

### Non-goals for the first release

- Live hospital, ABHA, PM-JAY TMS, or ambulance integration; production clinical use; automated diagnosis or prescribing; authenticated doctor identity; automatic document authenticity checks.
- Claiming a patient understands solely because an AI matched a few slots. Teach-back is a clinician-facing discrepancy signal. [AHRQ teach-back guidance](https://www.ahrq.gov/health-literacy/improve/precautions/tool5.html) describes a repeated explanation-and-check process.

### Failure conditions, even if the UI looks complete

- An unconfirmed or contradictory number appears as verified; a missing document turns green from speech alone; an edited fact leaves an old sign-off valid.
- A scripted response appears to be live AI, live telephony, a genuine hospital queue, or government eligibility.
- One role's update is lost, overwritten, or invisible to another role after refresh.
- OPD registration is presented as automatically creating a PM-JAY claim. [NHA's PM-JAY exclusion list](https://supportbeta.nha.gov.in/kb/faq.php?id=21) excludes outpatient care.

## 2. Approaches considered

| Approach | Benefit | Cost / reason for decision |
| --- | --- | --- |
| Expand the current plain JavaScript page and static Node server | Fastest reuse of the working angioplasty demo | Browser-local state and one large page make durable cross-role workflows and later modules awkward. |
| **Staged migration to one modular TypeScript web app** | Retains current rules/tests as reference; builds shared state and new modules incrementally; one deployable service | Requires a controlled migration and parity tests. **Selected recommendation.** |
| Build the friend's complete Next.js file tree in one pass | Matches the original document closely | A large rewrite would make it hard to identify which of many new journeys actually works. |

The selected direction uses **one Next.js/TypeScript application running as a Node server**, a small server-owned SQLite store for synthetic prototype data, pure domain functions, and replaceable speech/AI/telephony adapters. Next.js documents [route handlers](https://nextjs.org/docs/app/getting-started/route-handlers) and [Docker/Node deployment](https://nextjs.org/docs/app/getting-started/deploying). The new app targets Node.js 24.15+ so it can use its built-in [SQLite module](https://nodejs.org/download/release/v24.15.0/docs/api/sqlite.html), reducing native-package installation risk; this module is still release-candidate stability and remains behind our storage adapter. The current Next.js version is pinned and checked during implementation; the friend's `Next.js 15` and model names are suggestions, not frozen requirements. The existing `server.mjs`, `public/core.mjs`, and five passing tests stay as a fallback until the new core reproduces their checks and complete browser path.

Do not add microservices, a message broker, vector database, or generic agent layer. A single server and database are sufficient for the first complete system. Add a provider only when a concrete journey needs it.

### Decisions against the friend's original plan

The user asked us to retain the friend's version wherever it is stronger. These are explicit choices, so future work should not treat a stage delay as a feature deletion.

| Original feature or decision | Decision | Why |
| --- | --- | --- |
| B1 one-question-at-a-time voice registration, transcript source, read-back, correction, and explicit language switch | **Keep** its concrete interaction and edge cases; build after the core record | This is the right patient-facing flow. Language detection is advisory, and the patient can always choose the language; a switch never discards fields. |
| B2/B3/B4 hospital answers, staff-driven tokens/queues, spoken wayfinding | **Keep** the specified actions and screens | They extend the shared encounter; queue figures must be sourced from staff or a real feed, with synthetic figures labeled. |
| B5 two-way doctor/patient voice bridge, critical-number review, and repeated teach-back | **Keep**, but change the result from “Understood” to a reviewed discrepancy or “key details repeated in this attempt” | Matching words cannot establish comprehension or clinical safety. Both the source and the patient-language output need review. |
| B6 care-plan playback and questions | **Keep**; answer only from a current, clinician-confirmed plan | An old plan becomes stale when its source is corrected. |
| B7 registration and care-plan access from a basic phone | **Keep as a full-product target**; implement the same controller in a simulator first, then a real authorized phone provider | The keypad-phone path is important to access. It does not need to block the first keyless core release. |
| B8 scheme guidance and pre-auth preparation | **Keep**, but say “desk verification needed” until official checks happen | Spoken age or a fake beneficiary list cannot establish PM-JAY entitlement. |
| B9 danger phrase → warning and nurse alert | **Keep** the immediate warning and an actual, acknowledged staff alert; remove any implication of validated diagnosis or automatic dispatch | A keyword list can miss or misclassify symptoms. |
| B10–B13 staff and admin views, checklist, PDF, QR posters, demo reset | **Keep** | These remain part of the full system, added on the shared record. A synthetic sign-off is labeled as such until authenticated identity exists. |
| Original five-day big-bang build and fixed vendor/model names | **Change** to staged releases and provider interfaces | This protects the working code and keeps later features replaceable. |
| Two separate demo patients as the main story | **Change** the primary demo to one linked OPD/admission or inpatient story; a phone-only vignette can be secondary | One coherent case makes cross-role state and the eligibility boundary visible. |

## 3. Domain boundaries and shared record

**Patient** is a person in synthetic demo data. **Encounter** is an OPD visit or inpatient admission. An OPD encounter may lead to a separately recorded inpatient admission, but the outpatient encounter itself is not a PM-JAY claim. **Claim case** exists only for a supported inpatient episode with a selected, reviewed package. **Token** and **queue position** belong to a hospital service, not to claim readiness.

The server owns one versioned encounter record. Its important parts are:

| Object | Minimum fields | Rule |
| --- | --- | --- |
| Voice turn | speaker, channel, language selection/detection, original transcript, capture mode, time | Save exactly what was heard/typed; editable text is a new version. Audio retention is opt-in and off for the public synthetic demo. |
| Fact | kind, value, source turn/document/staff entry, status, revision | `proposed`, `confirmed`, `conflict`, or `withdrawn`; AI extraction alone never confirms. |
| Clinical instruction | medicine/test/follow-up/warning slots, source fact revisions, clinician confirmation | Patient audio is generated only from the currently confirmed version. |
| Teach-back attempt | patient words, compared slots, discrepancy, reviewer status | A match means “key details repeated in this attempt”; it does not certify comprehension or adherence. |
| Claim evidence | package/checklist version, required fields/documents, source revisions, reviewer | `ready` means a local preparation check passed, never government approval. Document presence and content review are distinct statuses. |
| Event | actor/role, action, encounter version, timestamp, affected revisions | Append an audit event on confirmation, correction, invalidation, attachment, review, and export. |

**Invariants:** A fact is never silently guessed; the original words remain visible. Numeric medicine details and negations require clinician review before patient playback. Edits to a confirmed instruction mark dependent patient playback and teach-back stale. Edits to an evidence fact or removal of a required attachment mark dependent claim checks and sign-off stale. A file upload proves a file exists, not that it is genuine or legible. A spoken correction cannot resolve a disagreement with the sticker until a person checks the original implant record and separately records the reviewed evidence value. Concurrent writes use an encounter revision and reject stale updates with a clear refresh/review prompt. Repeat requests use an action ID so a double tap cannot create duplicate tokens or sign-offs. An exported PDF carries its source revision and timestamp; the app can mark that revision superseded, but cannot revoke a file someone already downloaded.

This is a versioned record plus an append-only audit log, **not** full event sourcing. Each module reads a stable encounter/service interface instead of reaching into another module's tables. Later language, rules, and channel adapters may propose facts but cannot bypass confirmation or invalidation.

## 4. Voice and service boundaries

1. **Staff input:** Wispr Flow types into Pakka's focused doctor/nurse/desk fields. Pakka receives text as normal input; it does not claim a Wispr developer API. Flow's [language guidance](https://docs.wisprflow.ai/articles/3191899797) says Hinglish requires explicit selection and some languages are not auto-detected.
2. **Patient input:** microphone capture through a provider adapter when configured; keyless/browser capture only where supported. Text entry and labeled replay are fallbacks. Every turn shows transcript, chosen language, and a correction path before it changes the record.
3. **Speech output:** static recorded prompts or browser speech for the keyless demo; a configured TTS adapter later. No patient-facing clinical number or negation is spoken from an unconfirmed draft.
4. **Translation/extraction:** provider outputs are proposals validated against a schema and source text. A timeout or invalid result produces an explicit failure or a visibly labeled fixture, never a silent substitution. Language switching is user-controlled first; auto-detection is advisory.
5. **Phone, SMS, scheme lookup, and hospital-system integrations:** separate adapters added later. Simulator and synthetic lookup never claim to be a real phone line, official database, or hospital system.

## 5. Build sequence: working core first, entire system afterwards

Each stage ends in a runnable release, tests, a browser journey, and updated documentation. “Later” means a stage dependency, not a permanent removal from the friend's concept.

| Stage | Deliverable | Observable acceptance gate |
| --- | --- | --- |
| **0 — Preserve and map** | Baseline old app/tests, document the domain and synthetic fixtures; set up the new app beside the old demo with keyless Docker start. | Old five tests still pass; both old and new main screens can be started; no old behavior silently lost. |
| **1 — Shared record and voice core** | One synthetic admitted patient; encounter/fact versions and audit; staff Wispr-ready dictation; patient selects a language by voice or text and confirms the recognized transcript; doctor confirmation; cross-tab state. | A correction made in one role appears after refresh in another; unknown or unconfirmed fields remain blocked; keyless mode is clearly marked. Patient microphone capture is conditional on browser support or a configured provider; labeled text/replay covers unsupported browsers. |
| **2 — Verified care and claim handoff** | Doctor-confirmed care plan, patient-language playback, teach-back discrepancy, clinician review; separate angioplasty evidence checklist, document attachment/review, spoken doctor clarification, **synthetic demo acknowledgment** and prepared PDF. | A wrong frequency is flagged for review; a stent-value conflict and missing sticker stay blocked until the actual evidence is reviewed; correcting a fact invalidates affected outputs; an independent document is still required. The acknowledgment does not verify doctor identity. This is the **core prototype milestone**. |
| **3 — Hospital arrival and operations** | Voice registration, read-back/correction, department suggestion, token, staff queue, nurse view, public board, basic directions and non-diagnostic warning handoff. | A synthetic patient speaks, confirms, receives a token; staff call next; another screen updates; board contains token only; unsafe symptom language directs to human help without claiming triage. |
| **4 — Patient continuity** | Hospital Q&A, lab/pharmacy next steps, care-plan memory and later questions, additional reviewed language packs. | Answers cite confirmed hospital/clinician content; unsupported questions route to staff; changing a confirmed plan invalidates old answers. |
| **5 — Access channels and administration** | Phone simulator then real telephony/SMS for the full product when a provider and number are authorized; scheme *guidance* with source/version and desk verification; admin-editable hospital info, room map, checklists, QR posters. | Simulator and real adapters use the same controller; demo says “verification needed” rather than “approved”; admin revisions are visible and audited. |
| **6 — Real-world readiness** | Auth/role permissions, consent, data retention, localization review, accessibility, integration contracts with hospital/ABDM/TMS if authorized, security and clinical evaluation. | No real patient data before institutional approval and provider review; live integrations are tested and labeled; measured results identify method and sample. |

### Full feature traceability

`F` IDs refer to the friend's Part B. `H` IDs come from the user's supplied Round 2 build requirements. `P` IDs are our proposed system requirements. Runtime status is based on inspecting this workspace, not on the friend's proposed file tree.

| ID | Classification and source | Stage | Proof / current status |
| --- | --- | ---: | --- |
| F1 Voice registration | Friend B1 | 3 | Speech or typed turn → source-linked form → read-back → correction; **not built**. |
| F2 Ask hospital | Friend B2 | 4 | Answer cites an edited hospital KB entry; unknown routes to help desk; **not built**. |
| F3 Department/token/queue | Friend B3 | 3 | Staff-updated queue changes patient and public board; no real hospital feed yet; **not built**. |
| F4 Voice guide | Friend B4 | 4 | Confirmed orders create directions; patient can advance steps; **not built**. |
| F5 Doctor/patient bridge | Friend B5 | 2 | **Partial:** confirmed English instruction playback and patient repeat-back discrepancy reach the doctor; live two-way translation and reviewed additional languages remain. |
| F6 Care plan and memory | Friend B6 | 2/4 | **Partial:** one synthetic English instruction can be published and replayed; later questions and multi-step care memory remain. |
| F7 Phone registration | Friend B7 | 5 | Same controller via labeled simulator, then real provider for the full product when authorized; **not built**. |
| F8 Scheme helper | Friend B8 | 5 | Source-linked guidance; desk verifies actual eligibility; **not built**. |
| F9 Red-flag warning | Friend B9 | 3/6 | Warning and human handoff only; no unvalidated “emergency triage” claim; **not built**. |
| F10 Nurse view | Friend B10 | 3 | Queue, assisted intake, vitals and alert acknowledgement; **not built**. |
| F11 Doctor view | Friend B11 | 1–3 | **Partial:** synthetic implant-size dictation, source preview, proposal and explicit confirmation work in a browser; bridge and call-next remain. |
| F12 Ayushman desk | Friend B12 and Round 1 | 2 | **Partial:** shared deterministic checklist, stored document bytes, human-entered label review, conflict/correction, synthetic doctor acknowledgment, and versioned PDF work in Chrome. Fuller official package rules, authenticated review, and multilingual PDF fonts remain. |
| F13 Admin/demo | Friend B13 | 5 | **Partial:** synthetic reset exists; versioned KB/rooms/rules and admin view remain. |
| P1 Shared versioned encounter | Proposed | 1 | **Partial:** synthetic facts persist across requests and a browser refresh; output invalidation exists, while full cross-role screens and signatures remain. |
| P2 Source-linked correction graph | Proposed | 1–2 | **Partial:** exact source and fact revisions persist; dependent patient playback and claim-pack status can be marked stale. |
| P3 Separate OPD and IPD/claim episodes | Proposed; NHA exclusion | 1 | **Built in domain:** OPD cannot open the local claim path; inpatient can prepare one, without implying eligibility. |
| H1 Public source and keyless startup | User-supplied brief | 0–2 | Public GitHub remains **unverified**; old and new app main screens build/start without keys locally. |
| H2 `docker-compose.yml` | User-supplied brief | 0–2 | Present for old app; must be updated and clean-start tested for new app. |
| H3 Substantial original code | User-supplied brief | 0–2 | Measure on the submitted repository; do not rely on framework templates. |
| H4 Demo video ≤3 min | User-supplied brief | After core | Show actual running software; **not created**. |
| H5 Text-readable PDF deck | User-supplied brief | After core | Problem, users/scale, dependencies/failure/cost, launch; **not created**. |
| H6 Optional live link | User-supplied brief | After core | Incognito access and reset, only if hosted; **not built**. |

## 6. Module contracts and extension rules

The first implementation plan will define exact TypeScript interfaces. The boundaries here must remain stable:

```text
Patient/device → VoiceTurn adapter → proposed Fact(s) → human confirmation
                                           ↓
                         versioned Encounter + audit
                         ↙               ↓             ↘
                 care plan/teach-back   operations   claim evidence
                         ↓                              ↓
                patient playback                 Mitra review/export
```

- **Domain functions** calculate next question, provenance, invalidation, comparisons, queue estimate, and checklist state. They take plain data and return plain data; no provider call or UI state inside.
- **Application services** own transactions, actor/role checks, revision conflicts, event creation, and calls to domain functions.
- **Adapters** implement speech, AI, telephony, storage, notifications, and future hospital/TMS connections. Each has a deterministic synthetic implementation and an explicit failure result. Synthetic attachment bytes and metadata persist in the server's local data volume so refresh or restart does not silently erase an apparently complete case.
- **UI modules** subscribe to server state and submit commands; they do not decide medical readiness or claim validity locally.
- **Rule/language packs** are versioned data with source, reviewer and effective date. A newly added pack cannot retroactively make signed records ready.
- Every module adds a domain contract test, a cross-role integration test if it changes shared state, a visible error state, and a demo fixture. Avoid adding a generic framework for modules that do not exist yet.

## 7. Smallest credible end-to-end demonstration

**Start:** reset one synthetic inpatient angioplasty case. Show the selected language, synthetic-data badge, and source/checklist version.

1. Doctor dictates a discharge instruction with Wispr Flow and confirms the exact medicine number/negation shown by Pakka.
2. Patient hears the confirmed instruction in the reviewed demo language and repeats the wrong frequency. Pakka displays the discrepancy to the clinician; the clinician revises/explains and requests another teach-back. The UI reports only what was repeated and whether a human reviewed it.
3. Mitra sees a stent detail absent or conflicting with the separately reviewed sticker value. The doctor answers the precise question by voice; a person checks the original implant record and records its independently reviewed value before the conflict can clear. The doctor gives a synthetic demo acknowledgment. The sticker remains required as an attachment; the prepared pack becomes available only after all local checks.
4. Change the confirmed source fact once more: the old dependent output/sign-off becomes stale across screens. Reset restores the starting fixture.

**Fallback:** If the speech or translation provider is unavailable, use visible text plus a clearly marked synthetic replay through the same confirmation and rule-check code. Do not say a prerecorded clip was live recognition. The product works without any secret key; real language performance remains an unverified claim until tested.

## 8. Acceptance and evidence gates

- **Core gate:** Fresh-clone `docker compose up --build` opens the new main screen without keys; domain/unit tests, API/integration tests, and one browser journey pass; every cross-role correction survives refresh; malformed/duplicate/stale requests show safe errors; synthetic reset works. Docker availability must be verified on an actual machine; `npm test` alone does not prove Compose.
- **Safety gate:** Missing/unconfirmed/conflicting values never turn green; edited facts invalidate dependent output; every patient-facing critical number is clinician-reviewed; attachment presence is distinct from human content review; no speech-only evidence satisfies a document rule.
- **Evidence gate:** Tag each demonstrated item `LIVE`, `SEEDED REPLAY`, or `RECORDED`, and each outcome `OBSERVED`, `SIMULATED`, or `MEASURED`. Team rehearsal proves prototype behavior, not clinical safety or hospital demand.
- **Expansion gate:** A new module must use the existing encounter/service contracts and pass its own tests without changing the confirmed core journey. If a contract change is unavoidable, migrate persisted data and rerun the complete cross-role test.
- **Submission gate:** Public repository, current Compose startup, keyless main screen, original code, video, and deck are verified against the user's supplied brief before submission. The public organizer page and logged-in portal must be reconciled at that time; this roadmap deliberately has no submission date.

## 9. Open assumptions and decision owners

| Assumption | Owner / resolution before dependent stage |
| --- | --- |
| Initial demo language pair can be reviewed adequately by the team | Proposed default is English/Tamil because the friend's hospital example is set in Chennai. Before Stage 2, a team member fluent in both checks every fixed clinical phrase and number. If no such reviewer is available, use English-only clinical playback and label translated examples unvalidated; do not claim safe translation. |
| Staff will use Wispr Flow in a focused field | Team confirms installation and records one real dictation; typed input remains a fallback. |
| A real hospital might adopt the workflow | Unverified. No pilot, partner or procurement claim until actual contact/approval and observed use. |
| Clinical and scheme rule packs are correct for a site | Unverified until source/version and qualified reviewer are recorded. The prototype's angioplasty rules are illustrative. |
| A user can consent to real audio/data processing | No real patient data is collected in the synthetic public build. Consent/privacy and provider contracts are Stage 6 work. |

**Next artifact after this design is approved:** a task-level implementation plan for Stages 0–2, followed by separate plans for Stages 3, 4, 5, and 6. Those later plans will use the same domain contracts and will only be expanded to exact files/tests when their prerequisite stage passes.
