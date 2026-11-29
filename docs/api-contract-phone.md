# Pakka API contract: phone registration simulator (B7)

**Status:** written by the backend (2026-11-29), implemented on `be/phase5`. The frontend reviews it.

**What it is:** registering for an outpatient visit by phone call. The same registration rules run as at the kiosk (one
question at a time, nothing guessed, danger phrases stop it). No phone line is connected yet: a browser **simulator**
plays the caller. It speaks the prompts with `/api/tts`, takes speech with the mic, and has a keypad. The endpoints are
shaped like a telephony webhook ("say this, then gather digits or speech"), so a real provider (an authorised phone line
and SMS gateway, which costs money) can drive the same flow later.

Rules:
1. Consent is read out in full and given by pressing 1. Pressing 2, or hanging up, saves nothing that lasts: unfinished
   calls are removed after 30 minutes.
2. Age and mobile number are typed on the keypad. For the mobile, star (`*`) means "the number I am calling from", and is
   accepted only when that is an Indian mobile number. Everything else is spoken.
3. A danger phrase ends the call with the emergency message and raises a nurse alert (B9).
4. The caller's number, the call's state and every input are encrypted at rest; erasing the visit removes the call.
5. **No SMS is sent.** The patient ID and temporary password come back as `sms` with `simulated: true` for the simulator
   to show. Hindi and Tamil prompts are draft translations (`draft: true`).

Common rules apply (JSON, `Cache-Control: no-store`, `{ error }`, same-origin writes; no login: it is public like the kiosk,
with the same rate limit per caller).

---

## P1. A call is answered: `POST /api/phone/calls`
`{ "callerNumber": "+91 98410 23456", "syntheticAcknowledged": true, "actionId": "<uuid>" }` → `201` a call view (P4).
Synthetic mode needs `syntheticAcknowledged: true` (the simulator shows the demo notice first).

## P2. The caller presses keys or speaks: `POST /api/phone/calls/[id]/input`
`{ "digits": "45#" }` or `{ "speech": "रमेश नायक" }`, with `"actionId": "<uuid>"` → `200` the next call view.
- `digits`: `0-9`, `*`, `#` (1–12). A final `#` ends the entry. `speech`: the recognised words (1–300 chars).
- Same `actionId` again: the same reply, nothing repeated. `409 { reason: "call_over" }` after the call ended.
  `404` unknown call. `429` with `retryAfterSeconds` when the caller is over the rate limit.

## P3. Hang up: `POST /api/phone/calls/[id]/hangup` → `204`.

## P4. A call view
```json
{
  "callId": "…",
  "status": "active",
  "step": "question",
  "language": "hi",
  "say": { "text": "आपकी उम्र क्या है? उम्र कीपैड पर लिखें, फिर हैश दबाएं।", "language": "hi", "draft": true },
  "gather": { "input": "digits", "maxDigits": 3, "finishOnKey": "#" }
}
```
- `status`: `active` | `completed` | `ended`. `step`: `language` → `consent` → `question` → `confirm` → `done` (or `ended`).
- `gather`: `{ "input": "digits", "maxDigits", "finishOnKey": "#" | null }`, `{ "input": "speech" }`, or `null` when the
  call is over (the simulator says `say` and then hangs up).
- Keys: on `language`, 1 English, 2 Hindi, 3 Tamil. On `consent`, 1 agree, 2 end. On `confirm`, 1 correct, 2 start again.
- Three misses in a row end the call with "please come to the registration desk".
- Extra fields:
  - when completed: `receipt { encounterId, token, department, room }` and `sms { to, text, language, draft, simulated: true }`;
  - when a danger phrase ended it: `alertId`.

---

## Change log
| Date | Change |
| --- | --- |
| 2026-11-29 | First version by the backend: P1–P4. |
