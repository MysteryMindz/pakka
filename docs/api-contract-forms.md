# Pakka API contract: patient forms filled by voice

**What it is:** a patient form (first: the inpatient **admission form**) that the patient fills by speaking, in
English, Hindi or Tamil, on their own phone or with a nurse or desk staff member beside them. Every field can also be
typed. Forms are data (`product/seed/forms/*.json`): sections, fields, a spoken question per field in every language,
and a field kind that decides how an answer is understood. A new form is a new template, not a new screen.

## Rules
1. **Nothing is saved until the patient says it is right.** A spoken answer only returns *proposals*. A section is
   saved when the patient says "That is right, next", and the whole form is reviewed in a read-back before consent.
2. **Pakka never guesses.** A hedged answer ("I think…", "maybe", "or something", `शायद`, `அல்லது`) leaves the field
   empty and marked *not sure*, and Pakka asks a direct question ("Are you allergic to penicillin?"). Two phone numbers
   or two relationships are also asked again. "I don't know" is saved as **not known** only where the form allows it
   (`allowUnknown`), for staff to check.
3. **Every saved answer is checked against its words.** The server re-derives each value from the exact words (or,
   for a name or medicine, checks it is copied from an undoubted part of them). A value the words do not back is refused.
4. **AI only fills gaps.** With an AI provider configured, its proposals are used only for fields the rules found
   nothing for, never for a field the patient sounded unsure about, and only after the same check as rule 3.
5. **Answers are patient-reported.** They never confirm a clinical fact, never change the claim checklist, and are
   never shown green on staff screens.
6. **Consent keeps the exact words.** Rules alone decide agreed or declined from the words; a question or doubt is
   refused, so staff talk to the patient. A labelled machine translation is added for staff when available. Only a
   nurse, doctor or desk staff member can witness. **The hospital's signed consent form is still required.**
7. **No Aadhaar number** is asked for or stored; the desk scans the Ayushman card.
8. A **danger phrase** during the form stops it, shows the emergency message and raises a nurse safety alert for the visit.
9. **History is kept.** Each save is a new version (sealed at rest with the field-level key), with audit events
   `form.save_section`, `form.reviewed`, `form.consent` and `form.witness`. Erasing the visit removes its forms;
   resetting a synthetic demo case clears its form.

## Who can do what
| | Patient (own visit) | Nurse | Desk | Doctor | Admin |
| --- | --- | --- | --- | --- | --- |
| Read the form | yes | yes | yes | yes | yes |
| Fill it, record consent | yes | yes | yes | yes | no |
| Witness consent | no | yes | yes | yes | no |

The admission form exists only for inpatient visits (`IPD-` / `SYN-IPD-`).

## `GET /api/visits/[id]/forms/[formId]`
```json
{ "formId": "admission", "formVersion": 1,
  "status": "not_started | in_progress | awaiting_consent | awaiting_witness | complete",
  "record": { "revision": 6, "answers": { "kin_phone": { "status": "answered", "value": "9841023456",
      "exactText": "My son Arjun. His number is 98410 23456.", "sourceWords": "98410 23456", "context": null,
      "language": "en", "source": "voice" } },
    "confirmedSections": ["about", "contact", "health", "scheme"], "reviewedAt": "…",
    "consent": { "decision": "agreed", "words": "हाँ, मैं सहमत हूँ।", "language": "hi", "machineTranslation": null,
      "consenter": "patient", "representative": null, "interpreter": null, "recordedAt": "…",
      "recordedBy": { "id": "…", "name": "…", "role": "patient" }, "witness": { "id": "…", "name": "Nurse Ravi", "role": "nurse", "at": "…" } },
    "updatedAt": "…", "updatedBy": { "…": "…" } },
  "prefill": { "name": { "…": "from the visit's registration, when there is one" } },
  "history": [{ "revision": 6, "at": "…", "by": { "name": "Nurse Ravi", "role": "nurse" } }] }
```

## `POST /api/visits/[id]/forms/[formId]/turn`
One answer → proposals. Saves nothing.
```json
{ "sectionId": "health", "fieldId": null, "candidate": null, "language": "en", "actionId": "uuid",
  "exactText": "I take metformin for sugar. I think I am allergic to penicillin or something like that." }
```
→
```json
{ "proposals": [
    { "fieldId": "medicines", "status": "heard", "value": "Metformin", "display": "Metformin", "sourceWords": "I take metformin", "candidate": null },
    { "fieldId": "allergies", "status": "unsure", "value": null, "display": "", "sourceWords": "I think I am allergic to penicillin or something like that.", "candidate": "penicillin" } ],
  "warning": null, "extractor": "rules" }
```
`fieldId` answers one field's own question; `candidate` is what Pakka asked about when it was unsure. With
`"consent": true` (no section), the reply is `{ "consent": "agreed | declined | unsure" }`. A danger phrase returns
`"warning": { "message": "…", "alertId": "…" }` and no proposals.

## `POST /api/visits/[id]/forms/[formId]`
Every action sends `expectedRevision` (the revision on screen, `0` for a new form); a stale one gets **409**.
- `{ "action": "save_section", "sectionId": "contact", "answers": { "<fieldId>": <answer>, … } }`: every field of the
  section; `source` is `voice`, `typed`, or `registration` (must equal the registration's value).
- `{ "action": "reviewed" }`: the patient heard the read-back. A later changed answer clears it.
- `{ "action": "consent", "words": "…", "language": "hi", "consenter": "patient | representative",
  "representative": { "name": "Arjun", "relationship": "son" }, "interpreter": "…", "witnessed": true }`: after the
  read-back. `witnessed` only from staff.
- `{ "action": "witness" }`: a nurse, doctor or desk staff member who heard the consent.

Returns the form view (as `GET`). Errors: **422** with a reason the screen can show, **403** for a role or visit the
user may not use, **404** for an unknown form, a non-inpatient visit or a missing visit.
