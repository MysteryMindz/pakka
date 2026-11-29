# Pakka API contract: Phase 2 (doctor dictation, care plan, playback, teach-back, bridge)

**Status:** DRAFT by the frontend, for backend review. The backend owns server behaviour: it edits this file
with `contract:` commits and its wording wins. The Phase 1 file (`docs/api-contract.md`) is unchanged and
backend-edited only.

General rules from Phase 1 apply: JSON, `Cache-Control: no-store`, errors `{ "error": "…" }`, synthetic
data only, every write carries a fresh `actionId` (resend = same result), optimistic writes carry
`expectedRevision` (409 `{ error, currentRevision }` when the visit changed).

Safety rules this contract encodes (from `plan.md` and the build plan):
- AI or rule output is only a **proposal**. Nothing reaches the patient until the doctor confirms **every**
  care item and publishes.
- Medicine names and numbers are inserted **verbatim**, never machine-translated.
- Clinical playback only in a language whose pack is `status: "reviewed"`. Otherwise it is in a reviewed
  language (today English) with a normal, non-error "awaiting review" notice.
- Any correction makes playback, teach-back and the guide **stale**; stale outputs return no old text.
- Teach-back wording: "Key details repeated in this attempt" / "Difference for doctor review". Never "understood".

The demo visit is `SYN-IPD-001` (as today). **Open question for backend:** should registered OPD visits
(`SYN-OPD-…`) also accept these endpoints? The frontend builds against `[id]` and works with either.

---

## P1. Care item facts (written through the existing commands endpoint)

The single `care-instruction` fact is replaced by one fact per item. Writes use the **existing**
`POST /api/visits/[id]/commands` envelope (`propose` / `confirm` / `correct`, `expectedRevision`, `actionId`,
`actorRole: "doctor"`). The frontend sends one command per item, in order, refreshing the revision each time.

| `kind` | `factId` | Patient-facing meaning |
| --- | --- | --- |
| `care_medicine` | `care-medicine-<n>` (n = 1, 2, …) | One medicine with dose, times, food timing, days |
| `care_test` | `care-test-<n>` | A test to get done (lab, X-ray) |
| `care_warning` | `care-warning-<n>` | Come back / seek help if … |
| `care_avoid` | `care-avoid-<n>` | Something to avoid |
| `care_followup` | `care-followup` | When to return |

- `value` is an **opaque string produced by the server** (from P2 below). The frontend never builds or parses
  it; it copies `item.value` into the `propose`/`correct` command unchanged.
- `source` is `{ "kind": "staff_turn", "id": "<uuid>", "exactText": "<item.exactText>" }`: the exact dictated
  words for that item.
- **Editing** an item: the doctor edits that item's words, the frontend calls P2 with just those words, then
  sends `correct` with the new `value` and `exactText`. A value is always derived from words; there is no
  free-form field editing.
- **Removing** an item the doctor rejects before proposing: just don't propose it. Withdrawing an already
  proposed item: **open question for backend** (suggest `correct` is not enough; a `withdraw` command type, or
  P2 returns a server-side "withdrawn" value).
- `confirm` on any `care_*` kind requires `actorRole: "doctor"` (as for `clinical_instruction` today).
- Any `propose`, `correct` or `confirm` on a `care_*` fact makes `patient_playback`, `teachback` and
  `patient_guide` stale.

---

## P2. `POST /api/visits/[id]/care-plan/structure`
Doctor's dictated notes (typed, or dictated with Wispr Flow into the text box) → **proposed** items and a
dose-guard list. **Writes nothing** and needs no `expectedRevision`.

Request:
```json
{
  "actorRole": "doctor",
  "notesText": "Tab Paracetamol 500 mg one tablet three times a day after food for 5 days. Tab Pantoprazole 40 mg once a day before breakfast for 5 days. CBC and urine routine today. Come back if fever is above 102 or you see a rash. Avoid oily food. Review after 5 days.",
  "language": "en"
}
```
`notesText`: 1–4000 chars. `language`: the dictation language (Phase 2 supports `en`; others → 422).

Response `200`:
```json
{
  "extractor": "rules",
  "items": [
    {
      "factId": "care-medicine-1",
      "kind": "care_medicine",
      "exactText": "Tab Paracetamol 500 mg one tablet three times a day after food for 5 days.",
      "value": "<opaque, send back unchanged>",
      "summary": "Paracetamol 500 mg · 1 tablet · 3 times a day · after food · 5 days",
      "medicine": {
        "name": "Paracetamol",
        "strength": "500 mg",
        "form": "tablet",
        "dose": "1 tablet",
        "timesPerDay": 3,
        "slots": { "morning": true, "afternoon": true, "night": true },
        "food": "after",
        "days": 5
      }
    },
    {
      "factId": "care-test-1",
      "kind": "care_test",
      "exactText": "CBC and urine routine today.",
      "value": "<opaque>",
      "summary": "CBC, urine routine · today",
      "test": { "names": ["CBC", "urine routine"], "when": "today" }
    },
    {
      "factId": "care-warning-1",
      "kind": "care_warning",
      "exactText": "Come back if fever is above 102 or you see a rash.",
      "value": "<opaque>",
      "summary": "Come back if fever is above 102 or you see a rash"
    }
  ],
  "unparsed": [
    { "exactText": "Continue the old syrup.", "reason": "Medicine not named; write it out in full." }
  ],
  "doseGuard": [
    { "id": "g1", "factId": "care-medicine-1", "type": "drug", "text": "Paracetamol" },
    { "id": "g2", "factId": "care-medicine-1", "type": "number", "text": "500 mg" },
    { "id": "g3", "factId": "care-medicine-1", "type": "number", "text": "one tablet" },
    { "id": "g4", "factId": "care-medicine-1", "type": "frequency", "text": "three times a day" },
    { "id": "g5", "factId": "care-medicine-1", "type": "duration", "text": "5 days" },
    { "id": "g6", "factId": "care-warning-1", "type": "number", "text": "102" }
  ]
}
```
| Field | Meaning |
| --- | --- |
| `items[].factId` | Suggested id. Numbering continues after facts that already exist on the visit. |
| `items[].summary` | One-line English summary for the doctor's list (display only). |
| `items[].medicine` | Present only for `care_medicine`. `food`: `"before"` \| `"after"` \| `"with"` \| `null`. `slots` drive the morning/afternoon/night icons; `null` when the wording does not say (for example "every 6 hours"). `days` may be `null` ("until review"). |
| `items[].test` | Present only for `care_test`. |
| `unparsed[]` | Sentences that became no item. The doctor must rewrite or drop them; the frontend shows them in red and blocks Confirm until each is handled. |
| `doseGuard[]` | Every drug name, number, frequency, duration and **negation** ("do not", "stop", "avoid") found, with the exact words (`text` is a substring of that item's `exactText`). The frontend shows each as a checkbox; Confirm stays disabled until the doctor ticks every one. |

Errors: `403` if `actorRole` is not `doctor`; `422` bad input; `404` unknown visit.

---

## P3. `GET /api/visits/[id]/care-plan?lang=<code>&view=doctor|patient`
One server-computed view of the care plan, so neither screen parses fact values or imports domain code.
`lang` = the patient's chosen language (default `en`). `view=patient` omits doctor-only fields (`problems`,
proposed items).

```json
{
  "revision": 14,
  "items": [
    {
      "factId": "care-medicine-1",
      "kind": "care_medicine",
      "status": "confirmed",
      "revision": 9,
      "exactText": "Tab Paracetamol 500 mg one tablet three times a day after food for 5 days.",
      "summary": "Paracetamol 500 mg · 1 tablet · 3 times a day · after food · 5 days",
      "medicine": { "name": "Paracetamol", "strength": "500 mg", "form": "tablet", "dose": "1 tablet", "timesPerDay": 3, "slots": { "morning": true, "afternoon": true, "night": true }, "food": "after", "days": 5 }
    }
  ],
  "allConfirmed": true,
  "playback": {
    "status": "current",
    "sourceRevision": 13,
    "requestedLanguage": "hi",
    "language": "en",
    "languageStatus": "awaiting_review",
    "notice": "Playback is in English. Hindi is awaiting review by a fluent clinician.",
    "lines": [
      {
        "factId": "care-medicine-1",
        "kind": "care_medicine",
        "text": "Take 1 tablet of Paracetamol 500 mg three times a day, after food, for 5 days.",
        "spokenText": "Take 1 tablet of Paracetamol 500 milligrams three times a day, after food, for 5 days.",
        "verbatim": ["Paracetamol", "500 mg"]
      }
    ]
  },
  "teachback": {
    "status": "current",
    "attempt": { "exactText": "I take paracetamol 500 two times a day for 5 days", "language": "en", "at": "2026-12-01T10:12:00Z" },
    "result": "difference",
    "resultText": "Difference for doctor review",
    "perMedicine": [
      { "factId": "care-medicine-1", "name": "Paracetamol", "repeated": ["medicine", "strength", "duration"], "different": ["frequency"], "missing": ["food"] }
    ]
  },
  "guide": { "status": "not_created" }
}
```
| Field | Meaning |
| --- | --- |
| `items[].status` | `proposed` \| `confirmed`. Patient view lists confirmed items only, and only while `playback.status` is `current`. |
| `allConfirmed` | `true` when there is ≥ 1 item and every item is confirmed (publish is allowed). |
| `playback.status` | `not_created` \| `current` \| `stale`. When not `current`, `lines` is `[]` (never old text). |
| `playback.language` / `languageStatus` | The language the lines are in. `languageStatus: "reviewed"` when it equals `requestedLanguage`; `"awaiting_review"` when the requested pack is a draft and the lines fell back to a reviewed language. This is a normal state; `notice` explains it (in `language`). |
| `lines[].text` / `spokenText` | Built from a reviewed template with verbatim slots. `spokenText` is for TTS (units spelled out); the screen shows `text`. `verbatim` lists the exact substrings inserted untranslated (the UI renders them in bold). |
| `teachback.status` | `none` \| `current` \| `stale` (stale when the plan or playback changed after the attempt; then `perMedicine` is `[]`). |
| `teachback.result` | `details_repeated` \| `difference` \| `review_required`, with `resultText` in plain English: "Key details repeated in this attempt" / "Difference for doctor review" / "Details missing; doctor review needed". |
| `perMedicine[].repeated/different/missing` | Slots from `medicine`, `strength`, `dose`, `frequency`, `food`, `duration`. |
| `guide` | Phase 3 (`patient_guide`); `not_created` until then. |

---

## P4. Publish: `POST /api/visits/[id]/playback` (unchanged shape)
`{ "expectedRevision": 14, "actionId": "…", "actorRole": "doctor" }`. Now requires `allConfirmed`
(every `care_*` item confirmed, ≥ 1 item). `422` otherwise, with a message naming the first unconfirmed item.

---

## P5. Teach-back attempt (through the existing commands endpoint)
The patient repeats the plan in their words (voice or typing) in their language. Stored as today's
`teachback-attempt` fact (`kind: "teachback_attempt"`, `actorRole: "patient"`, `propose` first time,
`correct` after):
```json
{
  "type": "propose",
  "factId": "teachback-attempt",
  "kind": "teachback_attempt",
  "value": "{\"text\":\"मैं पैरासिटामोल दिन में दो बार लूँगा\",\"language\":\"hi\",\"playbackRevision\":13}",
  "source": { "kind": "patient_turn", "id": "<uuid>", "exactText": "मैं पैरासिटामोल दिन में दो बार लूँगा" },
  "actorRole": "patient"
}
```
`value` is JSON with `text` (= `exactText`), `language`, `playbackRevision` (= `playback.sourceRevision`).
The server compares it per medicine using that language's number and frequency words, and returns the result
in P3 `teachback`. A teach-back attempt does **not** make playback stale.

---

## P6. Bridge: `POST /api/visits/[id]/bridge` and `GET /api/visits/[id]/bridge`
A live doctor–patient conversation, each side in their own language.

`POST` request:
```json
{ "speaker": "patient", "language": "hi", "exactText": "मुझे रात में ज़्यादा बुखार आता है", "actionId": "…" }
```
`speaker`: `doctor` \| `patient`. `exactText`: 1–500 chars.

`POST` response `201` (also the shape of each item in `GET` → `{ "turns": [ … ] }`, oldest first):
```json
{
  "id": "bt-7",
  "speaker": "patient",
  "language": "hi",
  "exactText": "मुझे रात में ज़्यादा बुखार आता है",
  "translation": {
    "language": "en",
    "text": "I get more fever at night.",
    "method": "ai",
    "status": "shown",
    "draft": true
  },
  "clinical": false,
  "at": "2026-12-01T10:05:00Z"
}
```
| Field | Meaning |
| --- | --- |
| `translation.language` | Patient turns → the doctor's language (`en`). Doctor turns → the patient's language (the last patient turn's language, or `en`). |
| `translation.method` | `template` (reviewed pack) \| `ai` \| `none`. `none` when no translation is possible (`text` is `null`). |
| `translation.status` | Doctor turns: `proposed` until the doctor approves it (P6a); only then may it be shown or spoken to the patient. Patient turns: `shown` (displayed to the doctor, labelled machine translation). |
| `translation.draft` | `true` when the target pack is a draft or the method is `ai`: the UI shows the draft badge. |
| `clinical` | `true` when the turn has a drug name, a number with a unit, a frequency or a negation. For a **doctor** clinical turn the server returns `method: "none"` and the frontend says "Add this to the care plan instead". Clinical words are never machine-translated to the patient. |

### P6a. `POST /api/visits/[id]/bridge/[turnId]/approve`
`{ "actorRole": "doctor", "actionId": "…" }` → the turn with `translation.status: "approved"`. Only non-clinical
doctor turns can be approved (`422` otherwise). The patient screen shows and speaks approved doctor turns only.

---

## P7. Care questions (existing endpoint, widened)
`POST /api/visits/[id]/care-questions` gains `language`. Answers come only from **confirmed, current** items
(any item, not just one instruction), in the reviewed playback language. Unanswerable questions are saved
for the doctor exactly as today (`kind: "deferred"`, `saved: true`).

---

## P8. New UI text keys (`GET /api/i18n/[code]`, every pack)
Patient screen: `carePlanTitle` "Your care plan", `medicines` "Medicines", `tests` "Tests", `warnings` "Come back if",
`avoid` "Avoid", `followUp` "Next visit", `morning` "Morning", `afternoon` "Afternoon", `night` "Night",
`beforeFood` "Before food", `afterFood` "After food", `withFood` "With food", `forDays` "for {days} days",
`listen` "Listen", `repeatBack` "Tell us in your own words how you will take these medicines",
`repeatBackSend` "Check my words", `askQuestion` "Ask a question", `talkingWithDoctor` "Talking with the doctor",
`waitingForDoctor` "Your doctor has not shared the care plan yet.", `planChanged` "The doctor changed the plan. Please wait for the new version.",
`awaitingReview` "This language is awaiting review. Showing {language}.".

(The doctor screen is English only in Phase 2.)

---

## Change log
| Date | Change |
| --- | --- |
| 2026-11-29 | Phase 2 draft by frontend: P1–P8. Open questions: OPD visit ids; withdrawing a proposed item. |
