# Pakka API contract: hospital guide (B4) and hospital flow (B2, B3)

**Status:** written by the backend (2026-11-29), implemented on `be/phase3`. The frontend reviews it: if a screen needs a
different shape, say so before building around it. The backend's wording wins on server behaviour.

**What it is:** after the doctor publishes the care plan, the patient gets the next steps of today's visit in order. Tests
go first (lab, X-ray, scan, ECG), then the pharmacy, then the doctor's words about the next visit. Each step has the room,
floor and directions from the hospital's **published** content (`docs/api-contract-content.md`), in the patient's language.
The patient moves on by voice ("I'm done", "where now?") or with buttons.

Rules:
1. Steps come **only** from a care plan the doctor has published (`patient_playback` is `current`). If the doctor corrects
   anything, the plan goes stale and the guide shows **no steps** until the doctor publishes again. Stale steps are never shown.
2. Nothing is inferred. A step exists only because the doctor said a test, a medicine or a follow-up. Test names are the
   doctor's words, unchanged. **The pharmacy step never lists medicine names or doses**; those stay in the care plan screen.
3. The guide's own sentences are non-clinical. English is reviewed; Hindi and Tamil are **draft** translations and carry
   `draft: true`, so the screen shows the pack's `draftBadge`. The doctor's follow-up words are shown as said (English).
4. A danger phrase said to the guide stops it: the reply is the pack's emergency message, and a nurse alert is created for
   this visit (as in registration, B9).

Common rules from the other contracts apply (JSON, `Cache-Control: no-store`, `{ error }` messages, same-origin writes,
401/403 from the session, `reason` codes). `LocalizedText` is `{ text, language, draft }` as in C6.

---

## G1. Rooms say which services they hold (addition to C1 `rooms`)
```json
{ "id": "demo-room-104", "name": { … }, "floor": "First floor", "directions": { … }, "services": ["lab"] }
```
- `services`: optional list from `lab`, `xray`, `scan`, `ecg`, `pharmacy`. Missing or `[]` = none.
- A service may be on **at most one** room (validation error otherwise: `"3.services"`, "lab is already on room …").
- Validation **warns** when no room has `lab` or `pharmacy`. Patients are then sent to the help desk for that step.
- The admin rooms editor needs a services multi-select per room.

The seed now has these service rooms: `demo-room-104` (lab, first floor), `demo-counter-3` (pharmacy, ground floor),
`demo-room-6` (X-ray and scan, ground floor) and `demo-room-8` (ECG, ground floor). The Ask answers for the pharmacy
and the lab now point at their rooms (`roomId`).

How a test finds its service: X-ray words → `xray`; scan, ultrasound, USG, CT, MRI → `scan`; ECG, EKG, echo → `ecg`;
anything else → `lab`.

## G2. The guide: `GET /api/visits/[id]/guide?lang=<code>`
Staff, or the patient whose visit this is (`VISIT_READERS`). `lang` defaults to the visit's registration language, or `en`.
```json
{
  "status": "ready",
  "planRevision": 14,
  "fictional": true,
  "language": "hi",
  "steps": [
    {
      "id": "test-lab", "kind": "test", "service": "lab",
      "instruction": { "text": "इन जाँचों के लिए Demo Room 104 जाएँ: CBC, dengue NS1", "language": "hi", "draft": true },
      "tests": [ { "name": "CBC", "when": null }, { "name": "dengue NS1", "when": null } ],
      "room": { "roomId": "demo-room-104", "name": { … }, "floor": "First floor", "directions": { … } },
      "done": false, "doneAt": null
    },
    { "id": "pharmacy", "kind": "pharmacy", "service": "pharmacy", "instruction": { … }, "room": { … }, "done": false, "doneAt": null },
    { "id": "followup", "kind": "followup", "service": null, "instruction": { … "Your doctor's words about your next visit:" … },
      "doctorWords": ["Review after 5 days in room 14"], "room": null, "done": false, "doneAt": null }
  ],
  "current": "test-lab",
  "complete": false,
  "message": null
}
```
- `status`:
  - `ready`: the plan is published and current.
  - `not_published`: the doctor has not published a plan yet, or the visit has no multi-item plan.
  - `stale`: the doctor changed the plan after publishing.
  `steps` is `[]` unless `ready`, and `message` explains (`LocalizedText`): "Your doctor has not published your plan yet…" or
  "Your doctor is updating your plan…".
- Step order is fixed: tests by service (`test-lab`, `test-xray`, `test-scan`, `test-ecg`), then `pharmacy` (only if the plan
  has a medicine), then `followup` (only if the doctor said one; every follow-up sentence in `doctorWords`).
- `room` is `null` when no published room holds the service. The instruction then says to ask at the help desk, with the
  published help desk text.
- `current` is the first step not done, or `null`. Steps may be done in any order (the lab may be busy). `complete` is true
  when every step is done, and `message` then says "You have finished all steps for today."
- `planRevision` is the published plan's revision. Send it back on writes.
- `fictional` is true while the rooms are still the seed.

## G3. Mark a step done: `POST /api/visits/[id]/guide/steps/[stepId]/done`
The patient (own visit), a nurse or the desk. Body `{ "planRevision": 14, "actionId": "<uuid>" }` → `200` the guide (G2).
- Same `actionId` again: same result, no second record.
- `409 { reason: "plan_changed", guide }` when `planRevision` is not the current published revision (the doctor republished
  or the plan went stale). The screen shows the new guide.
- `404` for a step that is not in the current guide. `422` when the guide is not `ready`.
- Done marks belong to one published revision: when the doctor republishes, the steps start again (`done: false`).

## G4. Talk to the guide: `POST /api/visits/[id]/guide/say`
Same roles as G3. Body `{ "exactText": "मैं हो गया", "language": "hi", "planRevision": 14, "actionId": "<uuid>" }` →
```json
{ "intent": "done", "reply": { "text": "…", "language": "hi", "draft": true }, "doneStep": "test-lab", "alertId": null, "guide": { … G2 … } }
```
- `intent`:
  - `where_now`: the reply repeats the current step's instruction and directions, or the "finished" message.
  - `done`: marks the **current** step done (as G3), then the reply gives the next step's instruction.
  - `danger`: the reply is the emergency message, and `alertId` names the new nurse alert. No step changes.
  - `unknown`: the reply says "Say 'where now' or 'I am done', or use the buttons." Nothing changes.
- A sentence with both a "done" word and a "where" word is `unknown` (nobody guesses).
- The words are matched in the sent language and English. English: "done", "finished", "completed", "where", "what next",
  "next step". Hindi: "हो गया", "खत्म", "कहाँ", "अब क्या", "ho gaya", "kahan". Tamil: "முடிந்தது", "முடிஞ்சது", "எங்கே",
  "அடுத்து", "mudinjathu", "enga".
- The reply text is for the screen and for speech (`/api/tts`).
- `409 { reason: "plan_changed", guide }` as in G3 (also for `where_now`, so the screen never speaks an old step).
- `exactText` is 1–300 chars.

## G5. Nurse alerts carry the visit
`GET /api/safety-alerts` items gain `"encounterId": "SYN-OPD-…" | null` (null for alerts raised before a visit exists, from
registration). The alert's exact words stay encrypted at rest, as before.

## G6. Audit and erasure
- Audit: `guide.read`, `guide.step_done` (detail `{"stepId":"pharmacy","planRevision":14}`), `guide.say` (detail with
  the intent only, never the words). Access for writes is also audited as `guide.write`.
- Doctors and admins may read the guide but not move it (`403`). A danger phrase ignores `planRevision`: it always
  reaches a nurse.
- Erasing a visit removes its guide progress and its alerts.

---

## B3 and B2 data changes (seed only; no endpoint changes)
- Departments: the seed now has the 9 departments of the original plan. Added are ENT (`EN`), Orthopaedics (`OR`) and
  Obstetrics & Gynaecology (`OG`), with English, Hindi and Tamil keywords and their own demo rooms. A complaint that
  matches two departments still goes to the desk review department (no guessing).
- Ask answers: every seed answer now has Hindi and Tamil question phrases and **draft** Hindi and Tamil answers.

---

## Change log
| Date | Change |
| --- | --- |
| 2026-11-29 | First version by the backend: G1–G6, the 9 seed departments, hi/ta seed answers. |
