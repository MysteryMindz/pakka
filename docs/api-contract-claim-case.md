# Pakka API contract: Ayushman desk case tracker (B12)

**Status:** written by the backend (2026-11-29), implemented on `be/phase5`. The frontend reviews it.

**What it is:** for an inpatient scheme case, the Ayushman desk (the Mitra) follows the steps on the government portal:
pre-authorisation requested, any query and its answer, approved or rejected, then the claim after discharge. Pakka is
**not connected to the portal**: staff enter each step they see there, with its reference number. Pakka checks the order,
keeps who entered what and when, and shows the claim-preparation reminder.

Rules:
1. **Pakka never decides an outcome.** Every "approved" or "rejected" repeats what staff read on the portal, labelled
   "Portal shows …" and showing who entered it.
2. **Synthetic cases only** (`SYN-` ids), like the claim pack, until official package rules are loaded. A real case is
   `422 { reason: "synthetic_only" }`, and an outpatient visit is `422 { reason: "not_inpatient" }`.
3. The claim reminder is **illustrative**: 7 days from discharge, from `seed/rules/angioplasty-demo.json`, marked as not
   an official PM-JAY timeline. Running late never blocks a step and is never called a rejection.
4. Mistakes are withdrawn with a reason, never deleted; the withdrawn step stays visible.
5. Portal reference numbers and notes are encrypted at rest; erasing the case removes its steps.

Common rules apply (JSON, `Cache-Control: no-store`, `{ error }`, same-origin writes, 401/403 from the session).

---

## K1. The case: `GET /api/visits/[id]/claim-case`
Desk, doctor, nurse or admin. →
```json
{
  "encounterId": "SYN-IPD-001",
  "status": "preauth_query",
  "events": [
    { "id": "…", "kind": "admitted", "label": "Admitted", "at": "…", "reference": null, "note": null,
      "recordedBy": { "name": "Nurse Ravi", "role": "nurse" }, "recordedAt": "…", "withdrawn": null },
    { "id": "…", "kind": "preauth_requested", "label": "Pre-authorisation requested on the portal", "reference": "PA-2026-0042", … },
    { "id": "…", "kind": "preauth_query", "label": "Portal raised a query on the pre-authorisation", "note": "Send the ECG report", … }
  ],
  "next": [ { "kind": "preauth_query_answered", "label": "Query answered on the portal" }, { "kind": "discharged", "label": "Discharged" } ],
  "countdown": null,
  "rule": { "id": "angioplasty-one-stent-demo", "version": "synthetic-1", "claimTargetDays": 7, "claimTargetSource": "Illustrative demo reminder …", "illustrative": true }
}
```
- `status`: `not_started`, `admitted`, `preauth_pending`, `preauth_query`, `preauth_approved`, `preauth_rejected`,
  `discharged` or `claim_submitted`.
- `events`: every step, oldest first, withdrawn ones included (`withdrawn: { at, by, reason }`).
- `next`: the steps that may be entered now; show these as buttons.
- `countdown` is `null` until discharge. After discharge it is:
  ```
  { "state": "running" | "past_target" | "submitted", "deadline", "remainingHours", "overdue", "targetDays",
    "source", "illustrative": true, "text" }
  ```
  `text` is ready to show, for example "4 days 23 hours left of the 7-day target for preparing the claim." or
  "Past the 7-day target: check the applicable rules. This is a reminder, not a rejection."

## K2. Record a step: `POST /api/visits/[id]/claim-case/events`
`{ "kind": "preauth_requested", "at": "2026-11-20T10:00:00+05:30", "reference": "PA-2026-0042", "note": null, "actionId": "<uuid>" }`
→ `201 { event, case }` (the updated K1).

| `kind` | Needs before it | Needs | Who |
| --- | --- | --- | --- |
| `admitted` | nothing | — | desk or nurse |
| `preauth_requested` | admitted | `reference` | desk |
| `preauth_query` | requested; not yet approved or rejected | `note` (what the portal asks) | desk |
| `preauth_query_answered` | an unanswered query | `note` | desk |
| `preauth_approved` | requested; not rejected | `reference` | desk |
| `preauth_rejected` | requested; not approved | `note` (the portal's reason) | desk |
| `discharged` | admitted | — | desk or nurse |
| `claim_submitted` | discharged **and** pre-authorisation approved | `reference` | desk |

- `at` is when it happened (ISO 8601), not in the future, and not before the steps it needs.
- Each kind except the query pair may be recorded once; withdraw it to correct it.
- `reference` is at most 60 characters; `note` at most 300.
- Refusals are `422 { reason: "refused", error, case }`: show `error` next to the form.
- A nurse entering a portal step gets `403`. The same `actionId` again returns the same step.

## K3. Withdraw a step: `POST /api/visits/[id]/claim-case/events/[eventId]/withdraw`
`{ "reason": "Wrong time entered" }` (3–200 chars), desk or nurse → `200 { event, case }`. A step that a later one depends
on must be withdrawn after that later one (for example the claim before the discharge): `422 { reason: "refused" }`.
Withdrawing twice changes nothing.

## Audit
`claim_case.step` and `claim_case.withdrawn` with the visit and the step kind; never references or notes.

---

## Change log
| Date | Change |
| --- | --- |
| 2026-11-29 | First version by the backend: K1–K3. |
