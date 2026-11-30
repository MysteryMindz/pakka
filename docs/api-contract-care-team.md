# Pakka API contract: case care team

**What it is:** each case can name one **treating doctor** and one **Ayushman Mitra**. Automatic claim handoffs
(the next step of the missing-detail loop) go to these people. An assignment decides whose task inbox a handoff goes
to. It is not clinical authority and never changes a fact, an attachment, the checklist or the claim pack.

## Rules
1. **Pakka never picks between people.** Recipient order for an automatic handoff:
   1. the assigned person for that role, if their account is active;
   2. if nobody is assigned, the only active account with that role, but only when exactly one exists;
   3. otherwise nothing is sent, and the screen asks for an assignment (or an exact person in `/tasks`).

   If the assigned account is disabled, Pakka does **not** fall back to someone else.
2. **Who can change it:**

   | Slot | Nurse | Desk (Mitra) | Doctor | Admin |
   | --- | --- | --- | --- | --- |
   | Treating doctor | any doctor | any doctor | only themselves | anyone, or remove |
   | Ayushman Mitra | no | take or release only their own case | no | anyone, or remove |
3. **History is kept.** Every assignment, change and removal is a new row (who, when, by whom) and an audit event
   `care_team.assign`. Names are encrypted at rest.
4. **Reassignment moves open automatic tasks** for that role to the new person. They go back to "sent", so the new
   person acknowledges them, and the move is recorded in each task's history. Manual tasks are never moved.
5. **Erasing the visit** removes its assignments, its staff tasks and their history.

## `GET /api/visits/[id]/care-team`
Doctor, nurse, desk or admin. →
```json
{ "encounterId": "SYN-IPD-001",
  "team": { "doctor": { "id": "u_…", "name": "Dr Meera" }, "desk": null },
  "history": [ { "role": "doctor", "assignee": { "id": "u_…", "name": "Dr Meera" }, "by": { "id": "u_…", "name": "Nurse Ravi", "role": "nurse" }, "at": "…" } ],
  "candidates": { "doctor": [ { "id": "u_…", "name": "Dr Meera" } ], "desk": [ … ] },
  "can": { "doctor": "any", "desk": "none" } }
```
`can` is `any` (choose anyone), `self` (only "assign to me", and for the desk "release") or `none`.

## `POST /api/visits/[id]/care-team`
`{ "role": "doctor" | "desk", "userId": "u_…" | null }` (same-origin). Returns the same body as GET.
- `403 { reason: "role" }` when the caller may not make that change (audited as denied).
- `422` when the user is not an active account with that role.
- After a change, open automatic tasks for the role move to the new person, and the case's current step is handed
  over if nobody holds it yet. Both are best effort: the assignment stands even if the inbox update fails.

## `POST /api/visits/[id]/claim-workflow`
Desk or admin, same-origin. Explicitly hands the case's current step to the responsible person's inbox. Returns
`{ status: "sent" | "already_open", taskId, recipientName }`, `{ status: "choose_recipient", role }` or
`{ status: "no_step" }`. Reading a case (`GET /api/visits/[id]`) never creates tasks.
