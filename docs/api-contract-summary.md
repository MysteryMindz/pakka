# Pakka API contract: automation (urgent vitals alert, pre-visit summary)

**Status:** written by the backend (2026-11-29), implemented on `be/phase5`. The frontend reviews it.

Rule for all automation: **nothing is written by AI and nothing is invented.** Automated text is put together from what
the record already holds, says where each line came from, and leaves every clinical decision to a person.

---

## S1. Urgent vitals raise an alert
When saved vitals (`POST /api/visits/[id]/vitals`, V3) contain an **urgent** reading, the server raises one nurse
alert for that visit, at once. Its text is written by the server from the saved readings, for example
"Urgent vitals, tell the doctor now: SpO2 88 %. Recorded by Nurse Ravi.".
- The V3 response gains `"alertId": "…" | null`.
- One alert per saved record; replaying the same save raises no second alert.
- `GET /api/safety-alerts` items gain `"source": "danger_phrase" | "vitals"`. Existing alerts read as `danger_phrase`.
  Acknowledging works as for any alert. The `alerts` live topic (L1) changes when one is raised.

## S2. Pre-visit summary: `GET /api/visits/[id]/summary`
Doctor, nurse or admin (patients: `403`). →
```json
{
  "encounterId": "SYN-OPD-…",
  "compiled": "record_only",
  "notice": "Compiled from the visit record only (no AI). Check each line against its source before relying on it.",
  "token": "GM-004", "department": "General Medicine", "language": "hi",
  "lines": [
    { "text": "Kamala Devi, 78 years, female", "source": "registration", "exactText": null, "flag": null },
    { "text": "Complaint: Fever and breathlessness, for 3 days.", "source": "registration", "exactText": "बुखार और सांस फूलना / 3 दिन", "flag": null },
    { "text": "Answers given by Suresh Kumar (son or daughter), not the patient.", "source": "intake", "exactText": null, "flag": "attention" },
    { "text": "SpO2 88 % (Far outside the usual adult range …), recorded by Nurse Ravi.", "source": "vitals", "exactText": "SpO2 88", "flag": "urgent" },
    { "text": "Vitals alert (pending): …", "source": "alert", "exactText": "…", "flag": "urgent" },
    { "text": "Earlier visit on 2026-11-20 (General Medicine): Cough. Plan given: Take Cetirizine 10 mg once a day for five days.", "source": "previous_visit", "exactText": null, "flag": null }
  ],
  "previousVisits": [ { "encounterId": "…", "day": "2026-11-20", "department": "General Medicine", "problem": "Cough", "plan": ["…"], "planStatus": "published" } ]
}
```
- Lines come in this order: registration (name, age, sex; complaint and duration; place), intake (who answered and who
  helped), latest vitals (with range labels), alerts for this visit, and earlier visits.
- `source` says where a line came from. `exactText` is the original words where there are any, for example the patient's
  own complaint in their language. Show the line, and the words on demand.
- `flag`: `"urgent"` (an urgent reading, or an alert not yet acknowledged), `"attention"` (a reading outside range, an
  acknowledged alert, or answers given by someone else), or `null`.
- **Earlier visits** are the same patient account's other visits (the desk links returning patients, A6), newest first,
  at most 5. `plan` is the plan as the patient was told it, and only when it is still published and current:
  `planStatus` is `published`, `not_current` (changed afterwards) or `none`.
- Reading the summary is audited as `visit_summary.read` with the visit.

---

## Change log
| Date | Change |
| --- | --- |
| 2026-11-29 | First version by the backend: S1–S2. |
