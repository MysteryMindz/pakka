# Pakka API contract: Phase 2 (doctor dictation, care plan, playback, teach-back, bridge)

**Status:** drafted by the frontend, **reviewed and revised by the backend on 2026-11-29**. The backend owns
server behaviour and edits this file with `contract:` commits; its wording wins. The Phase 1 file
(`docs/api-contract.md`) is unchanged and backend-edited only.

General rules from Phase 1 apply: JSON, `Cache-Control: no-store`, errors `{ "error": "…" }`, synthetic
data only, every write carries a fresh `actionId` (resend = same result), optimistic writes carry
`expectedRevision` (409 `{ error, currentRevision }` when the visit changed).

Safety rules this contract encodes (from `plan.md` and the build plan):
- AI or rule output is only a **proposal**. Nothing reaches the patient until the doctor confirms **every**
  care item and publishes.
- A value is always what the doctor's **own words** parse to. Anything not said stays `null`; nothing is
  inferred (for example "three times a day" does **not** become morning/afternoon/night).
- Medicine names and numbers are inserted **verbatim**, never machine-translated.
- Clinical text (playback lines **and** medicine-card labels such as "After food") is shown only in a
  language whose pack is `status: "reviewed"`. Otherwise it is in a reviewed language (today English) with a
  normal, non-error "awaiting review" notice.
- Any change to a care item makes playback and teach-back **stale**; stale outputs return no old text.
- Teach-back wording: "Key details repeated in this attempt" / "Difference for doctor review". Never "understood".

**Visits:** Phase 2 endpoints serve **every visit that exists**: each OPD visit created by registration
(`SYN-OPD-…`, from the Phase 1 receipt's `encounterId`) and the inpatient case `SYN-IPD-001`. Unknown ids →
`404`. This is a working app, not a single demo case: the doctor screen opens any registered visit, and the
patient screen opens the patient's own visit. (A doctor token worklist to pick the visit follows; until then
open `/doctor/<encounterId>`.)

---

## P1. Care item facts (written through the existing commands endpoint)

The single `care-instruction` fact is replaced by one fact per item. Writes use the **existing**
`POST /api/visits/[id]/commands` envelope (`expectedRevision`, `actionId`, `actorRole: "doctor"`). The
frontend sends one command per item, in order, using the revision returned by the previous command.

| `kind` | `factId` | One fact is |
| --- | --- | --- |
| `care_medicine` | `care-medicine-<n>` | One medicine |
| `care_test` | `care-test-<n>` | **One** test. "CBC and urine routine" is two facts with the same `exactText`. |
| `care_warning` | `care-warning-<n>` | One "come back / seek help if …" sentence, verbatim |
| `care_avoid` | `care-avoid-<n>` | One "do not / avoid …" sentence, verbatim |
| `care_followup` | `care-followup-<n>` | One "review after N days …" sentence |

Commands on `care_*` facts:
- `propose` / `correct`: `value` is the **opaque string from P2**, copied unchanged; `source` is
  `{ "kind": "staff_turn", "id": "<uuid>", "exactText": "<item.exactText from P2>" }`. The server re-parses
  `exactText` and **rejects (`422`) any value that is not exactly what those words say**. So there is no
  free-form field editing: to change an item, the doctor edits its words, the frontend calls P2 with just
  those words, then sends `correct` with the returned `value` and `exactText`.
- `confirm`: as today.
- **`withdraw`** (new): `{ "type": "withdraw", "factId": "care-medicine-2", "actorRole": "doctor" }`. Removes an
  item that was already proposed or confirmed. A withdrawn factId may be proposed again later.
- Only `actorRole: "doctor"` may propose, correct, confirm or withdraw a `care_*` fact (`422` otherwise).
- Every `propose`, `correct`, `confirm` and `withdraw` on a `care_*` fact makes `patient_playback` and
  `teachback` stale (and `patient_guide` from Phase 3).

---

## P2. `POST /api/visits/[id]/care-plan/structure`
Doctor's notes (typed, or dictated with Wispr Flow into the text box) → **proposed** items and a dose-guard
list. **Writes nothing**; needs no `expectedRevision` or `actionId`.

Request:
```json
{
  "actorRole": "doctor",
  "notesText": "Tab Paracetamol 500 mg one tablet three times a day after food for 5 days. Amoxicillin 500 mg 1-0-1 for 1 week. CBC and urine routine today. Come back if fever is above 102 or you see a rash. Avoid oily food. Review after 5 days in Room 14.",
  "language": "en"
}
```
`notesText`: 1–4000 chars. `language`: the dictation language; Phase 2 supports `en` only (others → `422`).
Sentences are split on `.` `;` `!` `?` and new lines; a comma-joined line is split only when every piece is
readable on its own.

Response `200`:
```json
{
  "extractor": "rules",
  "items": [
    {
      "factId": "care-medicine-1",
      "kind": "care_medicine",
      "exactText": "Tab Paracetamol 500 mg one tablet three times a day after food for 5 days",
      "value": "<opaque, send back unchanged>",
      "summary": "Paracetamol 500 mg · 1 tablet · 3 times a day · after food · 5 days",
      "missing": [],
      "medicine": {
        "name": "Paracetamol",
        "strength": "500 mg",
        "form": "tablet",
        "dose": "1 tablet",
        "timesPerDay": 3,
        "schedule": null,
        "slots": null,
        "food": "after",
        "duration": { "count": 5, "unit": "day", "text": "5 days" }
      }
    },
    {
      "factId": "care-medicine-2",
      "kind": "care_medicine",
      "exactText": "Amoxicillin 500 mg 1-0-1 for 1 week",
      "value": "<opaque>",
      "summary": "Amoxicillin 500 mg · 2 times a day (1-0-1) · 1 week",
      "missing": [],
      "medicine": {
        "name": "Amoxicillin", "strength": "500 mg", "form": null, "dose": null, "timesPerDay": 2,
        "schedule": "1-0-1", "slots": { "morning": true, "afternoon": false, "night": true },
        "food": null, "duration": { "count": 1, "unit": "week", "text": "1 week" }
      }
    },
    {
      "factId": "care-test-1", "kind": "care_test", "exactText": "CBC and urine routine today", "value": "<opaque>",
      "summary": "CBC · today", "missing": [], "test": { "name": "CBC", "when": "today" }
    },
    {
      "factId": "care-test-2", "kind": "care_test", "exactText": "CBC and urine routine today", "value": "<opaque>",
      "summary": "urine routine · today", "missing": [], "test": { "name": "urine routine", "when": "today" }
    },
    {
      "factId": "care-warning-1", "kind": "care_warning", "exactText": "Come back if fever is above 102 or you see a rash",
      "value": "<opaque>", "summary": "Come back if fever is above 102 or you see a rash", "missing": []
    }
  ],
  "unparsed": [
    { "exactText": "Continue the old syrup.", "reason": "Not recognised as one item. Write one medicine, test or instruction per sentence, with the medicine named and how often to take it." }
  ],
  "doseGuard": [
    { "id": "g1", "factId": "care-medicine-1", "type": "drug", "text": "Paracetamol", "start": 4, "end": 15 },
    { "id": "g2", "factId": "care-medicine-1", "type": "number", "text": "500 mg", "start": 16, "end": 22 },
    { "id": "g3", "factId": "care-medicine-1", "type": "number", "text": "one", "start": 23, "end": 26 },
    { "id": "g4", "factId": "care-medicine-1", "type": "frequency", "text": "three times a day", "start": 34, "end": 51 },
    { "id": "g5", "factId": "care-medicine-1", "type": "meal", "text": "after food", "start": 52, "end": 62 },
    { "id": "g6", "factId": "care-medicine-1", "type": "duration", "text": "for 5 days", "start": 63, "end": 73 },
    { "id": "g7", "factId": "care-warning-1", "type": "number", "text": "102", "start": 24, "end": 27 }
  ]
}
```
| Field | Meaning |
| --- | --- |
| `items[].factId` | Suggested id; numbering continues after facts that already exist on the visit (withdrawn ones included). |
| `items[].exactText` | The sentence the item came from, trimmed, trailing `.` removed. Send it back as `source.exactText`. |
| `items[].summary` | One-line English summary for the doctor's list (display only). |
| `items[].missing` | Reasons this item **cannot be published yet**: `"frequency"`, `"duration"`, or `"unclear words: …"` (words the parser could not place, e.g. "at night"). The doctor may still propose and confirm it, but P4 publish is refused until the item is reworded. Show these in red. |
| `items[].medicine` | Only for `care_medicine`. Every field is `null` when not said. `strength` is verbatim (`"650"` stays `"650"`; no unit is added). `schedule`/`slots` are set **only** when a pattern like `1-0-1` was dictated; otherwise `null` (show no time-of-day icons). `food`: `"before"` \| `"after"` \| `"with"` \| `null`. `duration.unit`: `day` \| `week` \| `month`. |
| `items[].test` | Only for `care_test`: `name`, and `when` (`"today"`, `"tomorrow"`, …) or `null`. |
| `unparsed[]` | Sentences that became no item. Show in red; Confirm stays blocked until each is reworded (call P2 again) or dropped. |
| `doseGuard[]` | Every drug name, number, frequency, duration, food timing (`meal`) and negation (`negation`: "do not", "stop", "avoid", "no") in each item's `exactText`, with offsets into that `exactText`. Show each as a checkbox; Confirm stays disabled until every one is ticked. |

Errors: `422` bad input or `actorRole` not `doctor`; `404` unknown visit.

---

## P3. `GET /api/visits/[id]/care-plan?lang=<code>&view=doctor|patient`
One server-computed view of the care plan, so neither screen parses fact values or imports domain code.
`lang` = the patient's chosen language (default `en`).

```json
{
  "revision": 14,
  "items": [
    {
      "factId": "care-medicine-1", "kind": "care_medicine", "status": "confirmed", "revision": 9,
      "exactText": "Tab Paracetamol 500 mg one tablet three times a day after food for 5 days",
      "summary": "Paracetamol 500 mg · 1 tablet · 3 times a day · after food · 5 days",
      "missing": [],
      "medicine": { "name": "Paracetamol", "strength": "500 mg", "form": "tablet", "dose": "1 tablet", "timesPerDay": 3, "schedule": null, "slots": null, "food": "after", "duration": { "count": 5, "unit": "day", "text": "5 days" } }
    }
  ],
  "allConfirmed": true,
  "blockers": [],
  "playback": {
    "status": "current",
    "sourceRevision": 13,
    "requestedLanguage": "hi",
    "language": "en",
    "languageStatus": "awaiting_review",
    "notice": "Playback is in English. Hindi is awaiting review by a fluent speaker.",
    "lines": [
      {
        "factId": "care-medicine-1",
        "kind": "care_medicine",
        "text": "Take one tablet of Paracetamol 500 mg three times a day after food for five days.",
        "spokenText": "Take one tablet of Paracetamol 500 milligrams three times a day after food for five days.",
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
      { "factId": "care-medicine-1", "name": "Paracetamol", "repeated": ["medicine", "strength", "duration"], "different": ["frequency"], "missing": ["food", "dose"] }
    ]
  },
  "guide": { "status": "not_created" }
}
```
| Field | Meaning |
| --- | --- |
| `revision` | The visit revision; use it as the next `expectedRevision`. |
| `items[]` | Doctor view: every current item (`proposed` \| `confirmed`; withdrawn items are left out). Patient view: `[]`. The patient sees `playback.lines` only. |
| `allConfirmed` / `blockers` | `allConfirmed` is `true` when there is ≥ 1 item and every item is confirmed. `blockers` lists everything that stops P4 publish (unconfirmed items **and** items with `missing`); publish is allowed only when `blockers` is `[]`. |
| `playback.status` | `not_created` \| `current` \| `stale`. When not `current`, `lines` is `[]` (never old text). |
| `playback.language` / `languageStatus` | The language the lines are in. `reviewed` when it equals `requestedLanguage`; `awaiting_review` when the requested pack is a draft and the lines fell back to English. A normal state; `notice` (in `language`) explains it. **Medicine-card labels (Morning, After food, …) must use the pack for `playback.language`, not the chosen UI language.** |
| `lines[]` | One line per item, in item order. `text` is shown; `spokenText` is for TTS (units spelled out); `verbatim` lists the substrings inserted untranslated (render them in bold). |
| `teachback.status` | `none` \| `current` \| `stale` (stale when the attempt's `playbackRevision` is not the current `playback.sourceRevision`; then `perMedicine` is `[]`). |
| `teachback.result` | `details_repeated` \| `difference` \| `review_required`, with `resultText`: "Key details repeated in this attempt" / "Difference for doctor review" / "Details missing; doctor review needed". |
| `perMedicine[]` | Slots from `medicine`, `strength`, `dose`, `frequency`, `food`, `duration`. A slot the plan does not have is never listed. |
| `guide` | Phase 3 (`patient_guide`); `{ "status": "not_created" }` until then. |

---

## P4. Publish: `POST /api/visits/[id]/playback` (unchanged shape)
`{ "expectedRevision": 14, "actionId": "…", "actorRole": "doctor" }`. Requires P3 `blockers` to be empty.
`422` otherwise, with a message naming the first blocker. The old single `care-instruction` flow keeps
working until the old screens are removed.

---

## P5. Teach-back attempt (through the existing commands endpoint)
The patient repeats the plan in their own words (voice or typing) in their language. It is stored as the
existing `teachback-attempt` fact (`kind: "teachback_attempt"`, `actorRole: "patient"`, `propose` the first
time, `correct` after):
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
`value` is JSON with `text` (equal to `exactText`), `language`, and `playbackRevision` (equal to
`playback.sourceRevision`). The server compares it per medicine using that language's number and frequency
words (draft packs are fine here: the result goes only to the doctor) and returns it in P3 `teachback`. A
teach-back attempt does **not** make playback stale.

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
  "translation": { "language": "en", "text": "I get more fever at night.", "method": "ai", "status": "shown", "draft": true },
  "clinical": false,
  "at": "2026-12-01T10:05:00Z"
}
```
| Field | Meaning |
| --- | --- |
| `translation.language` | Patient turns → `en` (the doctor's language in Phase 2). Doctor turns → the language of the latest patient turn, or `en`. Same language → no translation (`method: "none"`, `text` = `null`). |
| `translation.method` | `ai` (only when an AI key is set) \| `none`. **Without keys every turn is `none`**: both screens show the original words only. There is no template translation in Phase 2. |
| `translation.status` | Patient turns: `shown` (displayed to the doctor; any `text` is labelled machine translation). Doctor turns: `proposed` until the doctor approves it (P6a), then `approved`; `shown` when there is no translation (no key, same language, or translation failed): the patient then sees the doctor's original words, labelled as untranslated; `withheld` for a clinical doctor turn, which never appears on the patient screen. |
| Who sees what | `GET …/bridge?view=patient` (the patient, signed in, gets this view whatever they ask) returns only the patient's turns and the doctor's non-clinical turns whose status is `approved` or `shown`. `view=doctor` (doctor, nurse, admin) returns every turn. Posting a doctor turn needs the doctor; a patient turn needs the patient, or a doctor or nurse holding the room tablet. Doctor turns are English in Phase 2 (`422` otherwise). |
| `translation.draft` | `true` whenever `method` is `ai`; the UI shows the draft badge. |
| `clinical` | `true` when the turn has a drug name, a number, a frequency, a duration or a negation (the P2 dose-guard rules). A **doctor** clinical turn gets `method: "none"`, and the doctor screen says "Add this to the care plan instead". Clinical words are never machine-translated to the patient. |

### P6a. `POST /api/visits/[id]/bridge/[turnId]/approve`
`{ "actorRole": "doctor", "actionId": "…" }` → the turn with `translation.status: "approved"`. Only non-clinical
doctor turns with a translation can be approved (`422` otherwise). The patient screen shows and speaks
approved doctor turns only.

---

## P7. Care questions (existing endpoint, widened)
`POST /api/visits/[id]/care-questions` gains `language`. Answers come only from **confirmed items in the
current published playback**, in the playback language. Phase 2 understands English questions only ("which
tablet after food", "how many days for paracetamol", "how many times a day", "what tests", "when is my next
visit", "what should I avoid", "when should I come back"). Every other question, including any question in
Hindi or Tamil, is saved for the doctor exactly as today (`kind: "deferred"`, `saved: true`).

**Backend change (2026-11-29, `be/phase4`): Hindi, Tamil and Hinglish.**
- **Questions:** the same questions are understood in Hindi, Tamil and Hinglish, for example "दवा कितने दिन लेनी है?",
  "எத்தனை முறை சாப்பிட வேண்டும்?" or "kaun si dawa khane ke baad". The answer is still only the confirmed plan, in the
  playback language: **English until that language's pack is reviewed**. Responses now carry `language` (of `answer`):
  - answered: `notice`, e.g. "Playback is in English. Hindi is awaiting review by a fluent speaker." (`null` in English);
  - deferred: `draft` (true for the Hindi and Tamil "saved for the doctor" reply, a draft translation).
- **P2 structure** now accepts `language` `en`, `hi` or `ta`; an unsupported language is `422`. Notes may be dictated in
  Hindi, Tamil or a mix with English. Only whole phrases with one meaning are read, for example "दिन में तीन बार",
  "खाने के बाद", "5 दिन तक", "एक गोली", "सुबह-शाम" (1-0-1), "ஒரு நாளைக்கு மூன்று முறை", "சாப்பாட்டுக்கு பின்",
  "5 दिन बाद फिर आना", "CBC टेस्ट आज". Each item keeps the doctor's own words in `exactText`, and medicine names stay as
  written (any script). Nothing is guessed. These go to `unparsed` for the doctor to write out:
  - a bare "दो बार" (per day or per week was not said);
  - "कल" (yesterday or tomorrow);
  - "ज़रूरत हो तो" (if needed);
  - any negation ("मत", "வேண்டாம்") inside a medicine or test sentence;
  - a conditional "don't" ("अगर पेट खराब हो तो दूध मत पीजिए"): the doctor splits it into a warning or writes it out.
- **Warnings and avoid items** in Hindi, Tamil and Hinglish are read (added on `be/phase5`):
  - a warning needs both a condition ("अगर … हो तो", "இருந்தால்", "agar") and a come-back-now phrase ("तुरंत वापस आएं",
    "உடனே வாருங்கள்", "emergency");
  - an avoid item must end in "मत खाइए", "से बचें", "சாப்பிட வேண்டாம்", "mat piyo" and similar.
  Both keep the doctor's words as their `text`.
- The dose guard highlights the drug names, numbers, frequency, food and duration phrases in the doctor's words, in any script.
- Patient playback is unchanged: English (reviewed) until a pack is reviewed, with the medicine name inserted verbatim.

---

## P8. New UI text keys (`GET /api/i18n/[code]`, every pack)
Patient screen: `carePlanTitle` "Your care plan", `medicines` "Medicines", `tests` "Tests", `warnings` "Come back if",
`avoid` "Avoid", `followUp` "Next visit", `morning` "Morning", `afternoon` "Afternoon", `night` "Night",
`beforeFood` "Before food", `afterFood` "After food", `withFood` "With food",
`listen` "Listen", `repeatBack` "Tell us in your own words how you will take these medicines",
`repeatBackSend` "Check my words", `askQuestion` "Ask a question", `talkingWithDoctor` "Talking with the doctor",
`waitingForDoctor` "Your doctor has not shared the care plan yet.", `planChanged` "The doctor changed the plan. Please wait for the new version.",
`awaitingReview` "This language is awaiting review. Showing {language}.".

No `forDays` key: durations come ready-made in `medicine.duration.text` and in `lines[].text`.
(The doctor screen is English only in Phase 2.)

---

## Change log
| Date | Change |
| --- | --- |
| 2026-11-29 | Phase 2 draft by frontend: P1–P8. Open questions: OPD visit ids; withdrawing a proposed item. |
| 2026-11-29 | (backend) P6 implemented: `withheld` status for clinical doctor turns; `shown` doctor turns are visible to the patient untranslated; patient-view filtering is server-side. P5 and P7 implemented as written; P7 answers carry `factIds`. |
| 2026-11-29 | (backend) Hindi, Tamil and Hinglish: P2 structures hi/ta notes (whole phrases only, doctor's words kept); P7 understands hi/ta questions, answers in reviewed English with `language` and `notice`; deferred replies in hi/ta carry `draft`. |
| 2026-11-29 | Backend review: endpoints serve every existing visit (registered OPD visits and `SYN-IPD-001`), not just the demo case; `withdraw` command added; one fact per test (`test.name`, `test.when`); `care-followup-<n>`; values must equal their words' parse (422 otherwise); `missing` per item and `blockers` in P3; `slots`/`schedule` only when a pattern is dictated; `duration` is `{count, unit, text}`; dose guard adds `meal` and offsets; card labels use the playback language; bridge has no translation without keys; care questions English-only in Phase 2; `forDays` key dropped. |
