# Pakka API contract: accounts, access and consent (real-patient readiness)

**Status:** DRAFT by the frontend, built on the backend's design (2026-11-29). The backend owns security
behaviour and edits this file with `contract:` commits; its wording wins. Retention and deletion, encryption at
rest and backups are added by the backend in §A10.

**Until §A1–§A9 are live and the data protections are in place, the "fictional data only" notice and
`syntheticAcknowledged` stay.** They are removed in one change by both sides.

Common rules:
- Sessions are an opaque server-side cookie (`HttpOnly`, `Secure` in production, `SameSite=Strict`, `path=/`).
  The frontend never reads or stores tokens (no `localStorage`, no `sessionStorage`); it calls same-origin `fetch`,
  which sends the cookie and the `Origin` header.
- **Role comes only from the session.** A staff request's `actorRole` field, if present, must match the session
  role (`403` otherwise); the existing request shapes keep `actorRole` for now so nothing breaks.
- Every write checks `Origin` (CSRF) and the role server-side.
- Status codes: `401` not logged in, or session expired (`{ "error": "…", "reason": "expired" | "missing" }`);
  `403` wrong role or wrong visit; `429` rate limited (`{ "error", "retryAfterSeconds" }`).
- Frontend behaviour: `401` → go to `/login?next=<current path>` (staff pages) or back to the patient's link page
  (patient pages); `403` → "You don't have access to this page." with a link home. Never show a stack trace.

---

## A1. Staff login: `POST /api/auth/login`
```json
{ "username": "dr.meera", "password": "…" }
```
- `200` `{ "user": { "id": "u_12", "name": "Dr Meera Rao", "role": "doctor", "mustChangePassword": false } }` and the
  session cookie.
- `401` `{ "error": "Wrong username or password." }` (the same message whether the user exists or not).
- `429` after repeated failures (lockout), with `retryAfterSeconds`.
Roles: `doctor` \| `nurse` \| `desk` \| `admin`.

## A2. `POST /api/auth/logout`
`204`. Clears the server session and the cookie. Safe to call when already logged out.

## A3. `GET /api/auth/me`
`200` `{ "user": { "id", "name", "role", "mustChangePassword" } }`, or `401`. Called by staff pages on load and
used to show the name, role and a Log out button.

## A4. `POST /api/auth/password`
`{ "currentPassword": "…", "newPassword": "…" }` → `204`. `newPassword` ≥ 10 characters. `422` with a plain
message when too short or same as the old one; `401` when `currentPassword` is wrong. When `mustChangePassword`
is `true`, every other staff endpoint returns `403 { "reason": "password_change_required" }` and the frontend
shows only the change-password screen.

---

## A5. Accounts (admin only)
No self-signup and no default passwords. The first admin is created by a one-time server command, never from
the browser.
- `GET /api/admin/users` → `{ "users": [ { "id", "username", "name", "role", "disabled", "lastLoginAt" } ] }`
- `POST /api/admin/users` `{ "username", "name", "role", "initialPassword" }` → `201` the user. The new user has
  `mustChangePassword: true`. `409` username taken.
- `PATCH /api/admin/users/[userId]` `{ "role"?, "disabled"?, "name"? }` → the user. Disabling ends that user's sessions.
- `POST /api/admin/users/[userId]/password` `{ "initialPassword" }` → `204`; sets `mustChangePassword: true` and
  ends their sessions.
An admin cannot disable or demote the last active admin (`422`).

---

## A6. Patient access (no patient login)
At registration the receipt (Phase 1 §7) gains a one-time patient link:
```json
{ "patientLink": { "path": "/p/Qm9kZ2V0LXNlY3JldC0xMjgtYml0", "expiresAt": "2026-12-01T23:59:59+05:30" } }
```
The secret is 128 random bits; the desk shows it once (on screen, printed, or as a QR code). It is never logged.

- Page `/p/[secret]` (frontend) asks for the **last 4 digits of the registered mobile**, then calls
  `POST /api/patient-access` `{ "secret": "…", "mobileLast4": "3456" }`:
  - `200` `{ "visitId": "SYN-OPD-…", "language": "hi" }` and a **patient session cookie scoped to that one visit**
    (read the plan, playback, teach-back, care questions, bridge, token status).
  - `401` `{ "error": "Those digits don't match." }`; `429` after repeated failures; `410` link revoked or expired.
- `POST /api/visits/[id]/patient-link` (desk, admin) → a new `patientLink`; the old one stops working.
- A patient session gets `403` on any other visit and on every staff endpoint.
- SMS OTP replaces the digits check once an SMS provider is configured (later).

---

## A7. Consent at registration
Before any registration field is saved, the patient (or the desk on their behalf) sees and accepts the consent
text in their language.
- `GET /api/consent?lang=<code>` →
```json
{
  "version": "2026-12-01",
  "language": "hi",
  "status": "draft",
  "title": "…",
  "sections": [
    { "heading": "What we collect", "text": "…" },
    { "heading": "Why", "text": "…" },
    { "heading": "Who can see it", "text": "…" },
    { "heading": "How long we keep it", "text": "…" }
  ],
  "spokenText": "…"
}
```
  (`status` follows the language pack: a draft consent text shows the draft badge, and the desk reads it aloud.)
- The Phase 1 opening turn (`POST /api/registration/turn` with `exactText: ""` and no `sessionId`) gains
  `"consent": { "version": "2026-12-01", "language": "hi", "accepted": true }`. The server stores a consent record
  (version, language, time, session). **No consent → `422`, no session, nothing saved.** Every later turn on that
  session is allowed only after it.
- The registration screen is public (kiosk use), rate limited per device/IP. Staff-assisted registration
  (`desk` logged in) records the desk user on the consent record.

---

## A8. Access audit
Every staff read of a patient's visit and every write is logged: who, role, visit, action, time.
- `GET /api/admin/audit?visitId=&userId=&from=&to=&cursor=` (admin) →
  `{ "events": [ { "at", "userId", "userName", "role", "visitId", "action", "result": "allowed" | "denied" } ], "next": "<cursor or null>" }`

---

## A9. Pages and who may open them
The server enforces this for both API routes **and** pages: the backend provides a server helper
`getSessionUser(): Promise<SessionUser | null>` (in `src/server/auth.ts`, usable from server components and
route handlers) so pages can redirect before rendering any patient data.

| Page | Who | Notes |
| --- | --- | --- |
| `/login` | anyone | Redirects to `next` (or the role's home) after login. |
| `/h/demo-ggh/register`, `/h/demo-ggh/ask` | anyone (kiosk) | Consent first (A7). |
| `/p/[secret]` | anyone with the link | Digits check (A6). |
| `/patient/[id]`, `/token/[id]` | the patient session for `[id]`, or staff | |
| `/doctor` (worklist), `/doctor/[id]` | `doctor`, `admin` | |
| `/nurse` | `nurse`, `admin` | |
| `/desk/[id]`, `/case/[id]` | `desk`, `admin` (`doctor` read-only for `/case`) | Desk can re-issue patient links. |
| `/admin` (users, audit) | `admin` | |
| `/board` | anyone | Token numbers only, never names. |

Role homes after login: doctor → `/doctor`, nurse → `/nurse`, desk → `/nurse` (queue), admin → `/admin`.

### A9a. Doctor worklist: `GET /api/doctor/visits?day=<YYYY-MM-DD>`
(doctor, admin) → `{ "visits": [ { "encounterId", "token", "department", "room", "name", "age", "sex", "problem", "status": "waiting" | "called" | "seen", "carePlan": "none" | "draft" | "published" | "stale" } ] }`,
newest first, today by default. Opening a row goes to `/doctor/<encounterId>`.

---

## A10. Retention, deletion, encryption at rest, backups
(Backend to specify.)

---

## Change log
| Date | Change |
| --- | --- |
| 2026-11-29 | Auth draft by frontend: A1–A9 on the backend's design (staff sessions, roles from session, patient link + mobile digits, consent before registration, access audit, page access, doctor worklist). |
