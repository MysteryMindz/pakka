# Pakka API contract: hospital content (B13): hospital, departments, rooms, answers

**Status:** DRAFT by the frontend (2026-11-29), from the admin screen's point of view, on the backend's design. The
backend owns server behaviour and edits this file with `contract:` commits; its wording wins.

**Why:** the hospital information, departments, rooms, directions and Ask answers are fictional demo content today
(`seed/hospital-info.json`, the rooms hard-coded in `departmentFor`). Real mode stays refused until the hospital's own
content is entered, reviewed and **published**. This contract replaces both sources.

Rules (from the backend's constraints):
1. Every kind is **versioned**: one **draft** at a time per kind, edited in place, then **published** (approved). Publishing
   records who and when and archives the previous version. Patients and the queue only ever see the published version.
2. Translatable text has its own `draft` | `reviewed` status per language, like the language packs. English is required.
3. Departments carry what the queue maths needs: code, room, average minutes per patient, doctors on duty.
4. **Admin only**, every action audited. The public reads only published hospital, rooms, department names and answers.
5. The shipped fictional content is the **seed** version (`fictional: true`). Real mode's fictional-content blocker lifts only
   when **every kind** has a published, non-seed version.

Common rules from the other contracts apply (JSON, `Cache-Control: no-store`, `{ error }` messages, same-origin writes,
401/403 from the session, `reason` codes).

---

## C1. Shapes

### Translatable text
```json
{
  "en": { "text": "Pharmacy, ground floor, past the registration desk", "status": "reviewed", "reviewedBy": "Records office" },
  "hi": { "text": "फ़ार्मेसी, भूतल, पंजीकरण काउंटर के आगे", "status": "draft", "reviewedBy": null },
  "ta": null
}
```
- One entry per offered language (`en`, `hi`, `ta` today; the list comes from `GET /api/languages`). `null` = not written yet.
- `en` is required and must be non-empty. `status` is set by the admin: `reviewed` means a fluent reader has checked
  this text (`reviewedBy` is a free-text name or role, up to 80 chars, kept for the audit). Saving a changed `text` resets
  that language's `status` to `draft` (the server enforces this, so an edit can never inherit an old review).
- Patients see `reviewed` text, or `draft` text labelled with the pack's `draftBadge`; a `null` language falls back to English.
  (Hospital content is non-clinical, so draft translations may be shown with a label, as the packs allow.)

### Kind `hospital` (one object)
```json
{
  "name": { "en": { "text": "Ganjam District Hospital", "status": "reviewed", "reviewedBy": "PRO" }, "hi": null, "ta": null },
  "address": { … },
  "helpDesk": { … },
  "emergencyEntrance": { … },
  "openingHours": { … },
  "phone": "+91 680 000 0000"
}
```
`phone` is plain text (not translated), optional.

### Kind `rooms` (list)
```json
[{ "id": "opd-14", "name": { … "Room 14" … }, "floor": "Ground floor", "directions": { … "Turn left after registration; third door" … } }]
```
`id`: `[a-z0-9-]{2,40}`, unique, never changes once published (departments refer to it). `floor`: plain text.

### Kind `departments` (list)
```json
[{
  "code": "GM",
  "name": { … "General Medicine" … },
  "roomId": "opd-14",
  "avgMinutesPerPatient": 6,
  "doctorsOnDuty": 3,
  "keywords": { "en": ["fever", "cough", "body pain"], "hi": ["बुखार", "खांसी"], "ta": ["காய்ச்சல்"] },
  "ageRule": null,
  "fallback": false
}]
```
- `code`: `[A-Z]{2,4}`, unique; it prefixes tokens (`GM-001`).
- `roomId`: a room in the rooms version that is (or will be, in the same publish) published.
- `avgMinutesPerPatient`: integer 1–120. `doctorsOnDuty`: integer 0–50 (0 = the department is open for registration but no
  doctor is on duty: the token screen shows no wait estimate, see C8).
- `keywords`: per-language lists of routing words or phrases (1–60 chars each, up to 50 per language). Matching is the
  backend's; a keyword list may be empty for a language (then that language never routes here by keyword).
- `ageRule`: `null`, or `{ "maxAge": 11 }` / `{ "minAge": 60 }` (integers 0–120). An age rule wins over keywords (for
  example Paediatrics for under-12s).
- `fallback`: exactly **one** department has `true`: where a visit goes when nothing matches (today "Registration desk review").
  It needs no keywords.

### Kind `answers` (list): the hospital Ask entries
```json
[{
  "id": "pharmacy",
  "questions": { "en": ["where is the pharmacy", "medicine counter"], "hi": ["फ़ार्मेसी कहाँ है"], "ta": [] },
  "answer": { … },
  "roomId": "pharmacy"
}]
```
`id` as for rooms. `questions`: per-language trigger phrases; at least one English phrase. `roomId` optional: the screen
adds that room's directions under the answer. Answers stay non-clinical: the validation warns on dose-guard patterns.

---

## C2. Overview: `GET /api/admin/content` (admin)
```json
{
  "fictionalBlocker": true,
  "kinds": [
    {
      "kind": "departments",
      "published": { "version": 1, "fictional": true, "publishedAt": "2026-11-29T10:00:00Z", "publishedBy": { "id": "seed", "name": "Shipped demo content" } },
      "draft": { "version": 2, "updatedAt": "2026-12-01T09:12:00Z", "updatedBy": { "id": "u_3", "name": "Asha Admin" }, "errors": 0, "warnings": 4 }
    }
  ]
}
```
`fictionalBlocker` is `true` while any kind's published version is the seed. The admin screen shows it as a banner:
"Real mode stays off until every kind has the hospital's own published content."

## C3. One kind: `GET /api/admin/content/[kind]` (admin)
`kind`: `hospital` | `departments` | `rooms` | `answers`. →
```json
{
  "kind": "rooms",
  "published": { "version": 3, "fictional": false, "data": [ … ], "publishedAt": "…", "publishedBy": { "id", "name" }, "approvedBy": { "id", "name" }, "note": "Added X-ray" },
  "draft": { "version": 4, "data": [ … ], "createdBy": { … }, "createdAt": "…", "updatedBy": { … }, "updatedAt": "…",
             "validation": { "errors": [ { "path": "1.directions.en.text", "message": "English text is required." } ],
                             "warnings": [ { "path": "1.directions.ta", "message": "No Tamil text: Tamil patients see English." } ] } },
  "history": [ { "version": 2, "fictional": false, "publishedAt": "…", "publishedBy": { … }, "approvedBy": { … }, "note": "…" } ]
}
```
`path` is a dotted path into `data` (list index, then field, then language), so the screen can put each message next to its field.
`history` lists archived versions, newest first (data not included; `GET /api/admin/content/[kind]/versions/[n]` returns one).

## C4. Draft lifecycle (admin)
- `POST /api/admin/content/[kind]/draft` `{ "from": "published" | "empty" }` → `201` the draft (copy of published, or empty).
  `409 { reason: "draft_exists" }` if a draft exists.
- `PUT /api/admin/content/[kind]/draft` `{ "data": …, "expectedUpdatedAt": "…" }` → `200` the draft with fresh `validation`.
  Saving never fails on validation; only publish does. `409 { reason: "draft_changed", draft }` if another admin saved first
  (the screen shows their version and asks to re-apply). `422` only for malformed shapes (wrong types, unknown fields).
- `DELETE /api/admin/content/[kind]/draft` → `204` discards it.

## C5. Publish (approve): `POST /api/admin/content/[kind]/draft/publish` (admin)
`{ "expectedUpdatedAt": "…", "note": "…" }` (`note` 0–200 chars, kept in history and audit) →
`200` the new published version. The old one is archived.
- `422 { reason: "invalid", validation }` while `validation.errors` is non-empty.
- `422 { reason: "missing_reference", missing: [ { kind: "rooms", id: "opd-22" } ] }`: a department or answer points to a room
  not in the published rooms (publish rooms first).
- **Real mode:** `403 { reason: "second_admin_required" }` when the publisher is the draft's author or last editor. A different
  admin must approve. Synthetic mode allows the author.
- `409 { reason: "draft_changed" }` as in C4.

## C6. Public reads (published content only; anyone, kiosk included)
- `GET /api/hospital?lang=<code>` →
```json
{
  "version": { "hospital": 3, "rooms": 3, "departments": 2 },
  "fictional": false,
  "hospital": { "name": { "text": "…", "language": "hi", "draft": true }, "address": { … }, "helpDesk": { … }, "emergencyEntrance": { … }, "openingHours": { … }, "phone": "…" },
  "rooms": [ { "id": "opd-14", "name": { … }, "floor": "Ground floor", "directions": { … } } ],
  "departments": [ { "code": "GM", "name": { … }, "roomId": "opd-14" } ]
}
```
  Each text is resolved for `lang` with fallback to English: `{ text, language, draft }` (`draft` true when that text is a
  draft translation, so the screen shows the draft badge). Departments expose only public fields (no keywords, minutes or
  doctor counts).
- `POST /api/hospital/ask` `{ "exactText": "…", "language": "hi" }` → `{ "kind": "answered", "answer": { text, language, draft }, "answerId": "pharmacy", "version": 4, "directions": { … } | null }`
  or `{ "kind": "unknown", "answer": { … "I do not have that information. Please ask the help desk." … } }`. This replaces
  the browser-side `domain/hospital-answers` import on `/h/demo-ggh/ask` (the Ask screen then works in every language).
- While a kind's published version is the seed, its public reads carry `"fictional": true`, and the screens keep the
  "fictional demo hospital" label.

## C7. What the published content drives (backend)
- Registration routing (replaces `departmentFor`): the age rule first, then keywords in the visit's language and English,
  then the fallback department. The receipt's `department` and `room` come from the published department and room names
  (in the visit language).
- Token screen: room name, floor and directions in the patient's language.
- Ask screen: C6 `ask`.

## C8. Wait estimate (queue maths)
`estimatedWaitMinutes = ceil(waitingAhead / max(doctorsOnDuty, 1) × avgMinutesPerPatient)` from the **published** department,
returned on the token status (`GET /api/queue/token/[id]`) as
`{ "estimate": { "minutes": 18, "basis": "3 ahead · 3 doctors · about 6 min each" } }`, or `{ "estimate": null, "reason": "no_doctor_on_duty" }`
when `doctorsOnDuty` is 0. The screen always labels it "estimate" and never shows it as a promise.

## C9. Audit
`content.draft.created`, `content.draft.saved`, `content.draft.discarded`, `content.published` (with version, note and approver),
and `content.publish.denied` (with the reason). No content text in the audit, only kind and version.

## C10. Admin screen (frontend, for reference)
`/admin` gains a **Hospital content** tab:
- Overview of the four kinds (C2), with the fictional-content banner.
- One editor per kind: hospital form; rooms table; departments table (room picker from rooms, minutes, doctors, age rule,
  keywords per language, fallback radio); answers list. Each translatable field has language tabs with the text, a status
  switch (draft/reviewed) and a "reviewed by" field.
- Errors and warnings from `validation` shown next to their fields (by `path`); Publish is disabled while there are errors.
- **Preview as a patient** in any language (C6 resolution rules, from the draft), and a **changes since published** list.
- Publish asks for a note; in real mode it explains that a second admin must approve.

---

## Change log
| Date | Change |
| --- | --- |
| 2026-11-29 | Content draft by frontend: C1–C10 on the backend's design (four kinds, per-language status, draft → published with second-admin approval in real mode, seed = fictional, public reads, routing, wait estimate, audit). |
