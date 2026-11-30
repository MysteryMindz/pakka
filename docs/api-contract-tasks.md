# Pakka staff task routing contract

This contract adds a small, auditable handoff inbox for the hospital staff roles. It is deliberately separate from clinical commands: creating or completing a task never changes a visit, checklist item, care plan, or attachment.

## Create a task

`POST /api/tasks` (doctor, nurse, desk, or admin; same-origin; authenticated)

The client must show the parsed transcript, exact staff recipient, linked visit ID, title, and message, then send `confirmed: true`. The server checks that the recipient is an active staff account and the visit exists. The server takes the sender role from the session, never from the request body.

```json
{
  "actionId": "client-generated-id",
  "confirmed": true,
  "encounterId": "SYN-IPD-001",
  "recipientId": "u_…",
  "title": "Missing stent detail",
  "message": "Please review the linked case and answer the stent detail question.",
  "transcript": "Send the missing stent detail to Nurse Ravi",
  "priority": "normal"
}
```

Task message, transcript, names, and cancellation reason use the existing field-level encryption when `PAKKA_DATA_KEY` is configured. The task and every state transition append an event and an access-audit record. Reusing `actionId` returns the original task and does not create a duplicate.

Tasks have `source: manual|workflow`. Workflow tasks are created server-side from the synthetic claim checklist after a safe state transition or a desk opens the case: missing clinical detail routes to a doctor, confirmed detail routes to the desk, an uploaded document routes to document review, a complete checklist routes to doctor sign-off, and a current prepared pack routes back to the desk for download. These handoffs never alter the checklist, attach a document, sign a claim, or predict approval.

## Read and update

- `GET /api/tasks?view=inbox|sent` returns the caller's tasks.
- `GET /api/tasks?view=recipients` returns active staff recipients only.
- `GET /api/tasks/:id` returns a task and its append-only event history for its sender, recipient, or an admin.
- `POST /api/tasks/:id` with `status: acknowledged|completed|cancelled` changes only an allowed state transition. Only the recipient can acknowledge/complete; the sender can cancel an open task; an admin can administer a task.

## Live topic

Staff screens may subscribe to `tasks` through `/api/events?topics=tasks`. The event stream contains only a version change, never task or patient text. Screens re-read the guarded task endpoint.
