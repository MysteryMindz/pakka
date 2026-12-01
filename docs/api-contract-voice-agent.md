# Pakka voice agent contract

This contract covers the staff voice agent and what grew around it: conversation memory, spoken confirmation, the voice log,
reminders, token calls, follow-up calls, the simulated ABHA consent exchange, and printouts. The rule from the tasks contract
still holds everywhere: **the agent prepares; a person confirms**, and every change goes through the same API and checks as the
screen's own button.

## Assistant

`POST /api/assistant` (doctor, nurse, desk, admin; same-origin)

```json
{
  "text": "OK, send that to the nurse",
  "path": "/desk/SYN-IPD-001",
  "input": "voice",
  "language": "hi",
  "memory": { "visitId": "SYN-IPD-001", "reply": "SYN-IPD-001. Angioplasty…", "last": [ /* the cards returned last time */ ] }
}
```

- `text` is at most 500 characters. Case ids said as words ("ai pee dee zero zero one", "IPD one") are read before parsing.
- `memory` is whatever the screen kept from the previous reply. **It is data, not authority**: every card in `memory.last` is
  rebuilt as a proposal and checked again (real case, real active staff member, the caller's role) like a new request. A case
  named in `text` that does not exist is answered with "Did you mean …?", never replaced by the remembered case.
- `input` (`voice` | `typed`) and `language` (`en`, `hi`, `ta`…) are recorded in the voice log only.

Response:

```json
{ "reply": "Here are 2 cards. Check each, then tap.", "provider": "rules", "memory": { "visitId": "SYN-IPD-002" },
  "logId": "voice_…", "actions": [ /* at most 3 */ ] }
```

Action kinds (each carries a human `label`):

| Kind | Fields | Carried out by (after a tap or a spoken yes) |
| --- | --- | --- |
| `open` | `path` | Navigation only (opens by itself when it is the only action) |
| `task` | `visitId`, `recipient`, `title`, `message`, `priority` | `POST /api/tasks` with `confirmed: true` |
| `vitals` | `visitId`, `exactText`, `readings`, `urgent` | `POST /api/visits/:id/vitals` (readings must still match the words) |
| `assign` | `visitId`, `role`, `user` | `POST /api/visits/:id/care-team` |
| `reminder` | `visitId`, `message`, `dueInMinutes` (1–1440) | `POST /api/tasks` with `recipientId: "me"` and `dueInMinutes` |
| `call_next` | `departmentCode`, `expectedRevision`, `token`, `room` | `POST /api/queue/call-next` (only the token that is next) |

Answered by rules, never by an AI: "what is missing", "read my tasks", alerts, patient search, vitals thresholds, urgent
cases, the queue, handover, reminders, token calls, corrections (`"95 nahi, 85"`), "make it urgent", "same for …", "cancel",
joined requests ("… and tell the doctor"), printing by voice, and refusing to mark a document received by voice.

**Spoken confirmation** happens on the screen: after a spoken request the screen reads the cards back and listens once; a yes
(`yes`, `haan`, `haan bhejo`, `சரி`, `allow`, `dikhao`…) carries out the cards exactly as a tap would; a no cancels them.

## Reminders

`POST /api/tasks` accepts `dueInMinutes` (integer, 1–1440) **only for a task to yourself** (`recipientId: "me"` or your own
id). The task gets `dueAt`; `GET /api/tasks?view=inbox` returns it. Screens speak a task when `dueAt` has passed.

## Voice log

- `GET /api/voice-log` (staff) → `{ entries, stats, scope }`: the caller's own entries, or the hospital's for an admin.
  `stats` is measured for one India day (`?day=YYYY-MM-DD`): requests by input, language and role, cards done by voice and
  by tap, median ask-to-done times, share answered by rules, requests per hour. Nothing is estimated.
- `POST /api/voice-log/outcome` `{ logId, kind, via: "voice"|"tap", ok, ms }`: only the person who asked, and only for a kind
  that request prepared.

Heard words, replies and names are encrypted at rest; a visit's rows are removed with the visit.

## Follow-up calls (simulated)

- `GET /api/visits/:id/followup` (staff) → the script in the patient's registration language (`intro`, three `questions`,
  `closing`, `closingUrgent`; Hindi and Tamil lines are drafts).
- `POST /api/visits/:id/followup` `{ question, exactText, actionId }` → `{ flag: urgent|attention|ok|unclear, note, alertId }`.
  Danger words create a safety alert at once.
- `POST /api/visits/:id/followup` `{ finish: true, answers: [{ question, exactText }] }` → a summary task (the patient's own
  words, "not a diagnosis") to the treating doctor, else to the caller.

## ABHA and records from other hospitals (simulated)

`/api/visits/:id/abha`. Every reply carries `simulated: true`. The Aadhaar number is checked (Verhoeff) and dropped: it is
never stored, logged or returned.

| Request | Who | Effect |
| --- | --- | --- |
| `GET` | Staff, the patient | `link` (masked and full ABHA, address, method), `consents`, record types, allowed hours |
| `GET ?records=1` | Doctor, nurse | Only under a **granted, unexpired consent to the caller**: `external` (fictional records) and `thisHospital` (other visits with the same ABHA). Otherwise `403`. Audited. |
| `POST { action: "link", abha }` | Desk, nurse, doctor, admin, patient | Links a 14-digit ABHA. A different ABHA ends open consents. |
| `POST { action: "send_otp", aadhaar }` | Desk, nurse, admin, patient | Demo only: returns `demoOtp` (no SMS) |
| `POST { action: "create", aadhaar, otp }` | Desk, nurse, admin, patient | Creates and links a demo ABHA and address |
| `POST { action: "request", types, hours, purpose }` | Doctor, nurse | Asks the patient; one waiting request per person; `hours` ∈ 1, 24, 72 |
| `POST { action: "decide", consentId, decision: "grant"|"deny", words? }` | The patient; or staff holding the device | Staff must record the patient's words and **may not answer their own request** (`via: assisted`) |
| `POST { action: "revoke", consentId }` | The patient, the requester, admin | Ends access at once |

A request not answered within 24 hours, or a grant past its hours, reads as `expired`. Every action is in the access audit.

## Printouts

Server pages under `/print/…` (`care-plan/:id`, `summary/:id`, `vitals/:id`, `form/:formId/:id`, `token/:id`, `claim/:id`,
`handover`, `audit`). Each checks the role that may read the same data on screen, records `print.<kind>` (allowed or denied) in
the access audit, and shows who printed it and when. `?auto=1` opens the browser's print dialog once the page is ready.

## Today dashboard

`GET /api/dashboard` (doctor, nurse, desk, admin) → `{ role, day, tiles, now, sections }`, read-only, built from the record:
`tiles` are done-of-total counts per role (patients seen, care plans to publish, vitals taken, admission forms, safety alerts,
tokens called, claims ready, tasks; admin adds staff accounts and voice requests), `now` lists urgent alerts and urgent or
overdue tasks, and `sections` list what remains, each row with the `href` of the screen where it is done.

## Patient history

`GET /api/visits/:id/history` (staff, or the patient for their own visit; audited as `history.read`) → `{ scope, patient,
visits, timeline, consents, notice }`. Visits are the patient's visits at this hospital, linked by their patient account and
their ABHA. `scope` trims the data to what the role may see: `clinical` (doctor, nurse, admin) adds vitals, alerts and the
full timeline; `desk` gets visits, published plans, forms, documents and tasks (no vitals or alerts); `patient` gets their
visits, published plans and records consents. Page: `/history/:id`.

## English for staff

Patient names and complaints in Devanagari or Tamil reach staff screens **English first** with the patient's words kept
beside them. `english.method` is `ai` (an AI translation, synthetic mode only) or `rules` (Pakka's own spelling of names
and symptom word list, `domain/staff-english.ts`: no data leaves the server). `english.complete: false` means some words were
not in the list. Applies to the worklist, the visit summary, voice rounds, safety alerts (`english` on each alert) and the
dashboard.

## Live updates

Unchanged events (`/api/events`), with one client rule: **screens that watch the same topics share one EventSource**.
Browsers allow about six open connections per site over HTTP/1.1; one stream per panel used them all on the doctor's case page.
