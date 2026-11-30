# Pakka API contract: scheme help (B8)

**Status:** DRAFT by the frontend (2026-11-30). The backend owns server behaviour and edits this file with `contract:`
commits; its wording wins.

**What it is:** after registering, a patient can find out which government health schemes **might** cover their care
(for example Ayushman Bharat PM-JAY or a state scheme) and which documents to bring. They answer a few simple questions
by voice or typing, in their language. The registration desk then checks on the official portal and records what it found.

Rules:
1. **Pakka never decides eligibility.** Results say "might apply" and "the desk will check". The words "eligible",
   "approved", "covered" or "guaranteed" never appear in a result. Only the desk records what the official portal says.
2. **Scheme facts are hospital content**, not code. Each scheme is a B13 content item (`docs/api-contract-content.md`):
   versioned, draft → published, per-language `reviewed` status, admin only, audited. Every scheme carries its official
   source and the date someone last checked it. Rules change and differ by state, so the hospital owns them.
3. The shipped sample schemes are **fictional** (`fictional: true`, clearly labelled). Real mode's fictional-content blocker
   also covers `schemes`: real mode stays off until the hospital publishes its own, non-seed schemes.
4. Answers are patient data: encrypted at rest, removed with the visit, never in the audit (the audit records only that
   answers were saved or checked).
5. Non-clinical, so draft translations may be shown with the draft badge (as for hospital content).

Common rules from the other contracts apply.

---

## S1. Content kind `schemes` (addition to C1)
```json
[{
  "id": "pmjay",
  "name": { "en": { "text": "Ayushman Bharat PM-JAY", "status": "reviewed", "reviewedBy": "Arogya Mitra" }, "hi": { … }, "ta": { … } },
  "summary": { … "Free treatment for admissions at empanelled hospitals, up to a yearly limit per family." … },
  "documents": { … "Aadhaar card; Ayushman card if you have one; ration card" … },
  "appliesTo": ["admission"],
  "match": { "anyOf": [ { "question": "ayushmanCard", "is": "yes" }, { "question": "rationCard", "is": "yes" }, { "question": "age70", "is": "yes" } ] },
  "states": [],
  "source": { "title": "PM-JAY official site", "url": "https://pmjay.gov.in" },
  "lastCheckedOn": "2026-11-30"
}]
```
- `appliesTo`: `opd` and/or `admission`; empty = both.
- `match.anyOf`: the scheme is shown as "might apply" when **any** listed answer matches. `is`: `yes` | `no`. An answer
  of `not_sure` never matches, but schemes it could affect are listed under "ask the desk" (S3).
- `states`: two-letter state codes (`OD`, `TN`, …) where the scheme runs; empty = all states.
- `source.url` must be `https://`; `lastCheckedOn` is required (validation error otherwise). A warning appears when
  `lastCheckedOn` is more than 90 days old.
- The admin content screen edits this kind like the others (C3–C5).

## S2. The questions (fixed set; text from the language packs)
| key | asked as (English pack text) | answers |
| --- | --- | --- |
| `ayushmanCard` | "Do you have an Ayushman card (PM-JAY card)?" | `yes` \| `no` \| `not_sure` |
| `rationCard` | "Do you have a ration card?" | `yes` \| `no` \| `not_sure` |
| `state` | "Which state is your home in?" | a state code (pre-filled from registration when the place names one, editable) |
| `visitType` | not asked: from the visit (`opd` for registered OPD visits, `admission` for inpatient episodes) | |
| `age70` | not asked: from the registered age (`yes` when 70 or older) | |

Pack keys (every pack): `schemeTitle` "Help with treatment costs", `schemeIntro` "Answer three questions. The registration
desk will check the official portal for you.", `schemeAyushmanCard`, `schemeRationCard`, `schemeState`, `schemeYes` "Yes",
`schemeNo` "No", `schemeNotSure` "Not sure", `schemeCheck` "Show schemes", `schemeMightApply` "These schemes might apply to you",
`schemeAskDesk` "Ask the desk about these", `schemeNone` "No scheme in the hospital's list matches your answers. The desk can still help.",
`schemeDocuments` "Bring", `schemeSource` "Source", `schemeLastChecked` "Last checked", `schemeDeskWillCheck`
"The registration desk will check this on the official portal. This is not a decision.", `schemeDeskChecked` "The desk checked:".

## S3. `GET /api/visits/[id]/scheme-help?lang=<code>`
The patient (own visit), desk, nurse, doctor or admin. →
```json
{
  "status": "answered",
  "questions": [ { "key": "ayushmanCard", "text": { "text": "…", "language": "hi", "draft": true }, "answers": ["yes", "no", "not_sure"] }, … ],
  "answers": { "ayushmanCard": "yes", "rationCard": "not_sure", "state": "OD", "visitType": "opd", "age70": "no" },
  "mightApply": [
    { "schemeId": "pmjay", "name": { text, language, draft }, "summary": { … }, "documents": { … },
      "why": { … "You said you have an Ayushman card." … }, "source": { "title", "url" }, "lastCheckedOn": "2026-11-30" }
  ],
  "askDesk": [ { "schemeId": "…", "name": { … }, "why": { … "You were not sure about your ration card." … } } ],
  "notForThisVisit": [ { "schemeId": "pmjay", "name": { … }, "why": { … "Covers admissions, not OPD visits." … } } ],
  "fictional": true,
  "desk": { "status": "pending", "checkedAt": null, "checkedBy": null, "outcome": null, "note": null }
}
```
- `status`: `not_started` (no answers yet; lists are empty) | `answered`.
- `why` is built from the scheme's `match` and the answers (no free text, nothing invented).
- `notForThisVisit` lists schemes that match the answers but not the visit type, so a patient isn't told an
  admission-only scheme applies to an OPD visit.
- `desk`: what the desk recorded (S5); `status` `pending` | `checked`.

## S4. `POST /api/visits/[id]/scheme-help/answers`
The patient (own visit), or desk, nurse or admin helping them. Body
`{ "answers": { "ayushmanCard": "yes", "rationCard": "not_sure", "state": "OD" }, "actionId": "<uuid>" }` → `200` S3.
Answering again replaces the answers and sets `desk.status` back to `pending` if it was `checked`.
`422` unknown keys or values. `visitType` and `age70` are always taken from the visit, never from the body.

## S5. Desk check: `POST /api/visits/[id]/scheme-help/desk-check` (desk, admin)
`{ "outcome": "found_on_portal" | "not_found_on_portal" | "documents_needed" | "not_checked", "note": "…", "actionId": "…" }`
(`note` 0–300 chars) → `200` S3, with `desk.status: "checked"`, `checkedBy` (the signed-in user's name) and `checkedAt`.
The patient screen shows the outcome as the desk's words ("The desk checked: found on the official portal"), never as
an approval by Pakka.

## S6. Desk list: `GET /api/scheme-help?status=pending|checked&day=<YYYY-MM-DD>` (desk, admin)
→ `{ "day": "2026-11-30", "items": [ { "encounterId", "token", "name", "answeredAt", "mightApply": ["pmjay"], "askDesk": ["…"], "desk": { … } } ] }`,
oldest first, today (India time) by default. Each read is audited. The `worklist` live topic (L1) or a new `schemes` topic
changes when answers or checks are saved.

## S7. Audit
`scheme_help.answered`, `scheme_help.read`, `scheme_help.desk_checked` (detail: the outcome only), and the content
events for the `schemes` kind.

---

## Change log
| Date | Change |
| --- | --- |
| 2026-11-30 | Draft by frontend: S1–S7 (schemes as B13 content with sources and last-checked dates, three questions, "might apply" / "ask the desk" / "not for this visit", desk check, desk list). |
