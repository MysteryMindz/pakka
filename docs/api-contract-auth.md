# Pakka API contract: accounts, access and consent (real-patient readiness)

**Status:** DRAFT by the frontend, built on the backend's design (2026-11-29). The backend owns security
behaviour and edits this file with `contract:` commits; its wording wins. Retention and deletion, encryption at
rest and backups are added by the backend in §A10.

**Until §A1–§A10 are live and the data protections are in place, the "fictional data only" notice and
`syntheticAcknowledged` stay.** They are removed in one change by both sides, through the data mode below.

## A0. Data mode (backend)
`PAKKA_DATA_MODE` = `synthetic` (default) | `real`. `GET /api/config` gains `"dataMode"`.
- **synthetic**: today's behaviour. Visit ids start `SYN-`, `syntheticAcknowledged` is required, and the
  "fictional data only" notice is shown. Logins and roles (A1–A9) are **still enforced**.
- **real**: the server **refuses to start** unless all of these hold: HTTPS is in front (secure cookies), the data
  encryption key is set (A10), at least one admin exists, and the consent text for every offered language has
  `status: "approved"` (A7). Then the notice and `syntheticAcknowledged` are dropped and ids lose the `SYN-` prefix.
  The frontend reads `dataMode` and shows the notice only in `synthetic`.
Real mode is still only for a hospital that has approved Pakka (data-protection review under the DPDP Act).
The software cannot grant that approval.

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
- `429` after repeated failures (lockout), with `retryAfterSeconds`. Lockout: 5 failures in 15 minutes per
  username, and separately per client address.
Roles: `doctor` \| `nurse` \| `desk` \| `admin` \| `patient` (A6). Usernames are case-insensitive. Passwords are hashed with
scrypt and never logged or returned. Sessions: 8 h absolute, 30 min idle; logging in again replaces the old session
cookie.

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

## A6. Patient accounts: every user signs in with an ID and password
**Changed 2026-11-29 at the user's request:** patients sign in like staff, with an ID and password, instead of a
secret link plus mobile digits. One login page and one session model serve every role:
`doctor` | `nurse` | `desk` | `admin` | `patient`. After sign-in, the app shows who is signed in (name and role),
and each role sees only its own screens and data (A9).

- **Created at registration.** When registration completes (Phase 1 §7), the server creates a patient account (or
  re-uses the patient's existing one, see below) and the receipt gains:
```json
{ "patientAccount": { "username": "P-482913", "temporaryPassword": "kite-river-4821", "isNew": true } }
```
  `username` is a generated patient ID (not the mobile number, which is guessable). `temporaryPassword` is
  random (≥ 10 characters, easy to read aloud and type), returned **once**, stored only as an scrypt hash, never
  logged. The kiosk shows both on screen in large type and clears them after 2 minutes or on "Done"; the desk may
  print them on the token slip.
- **Returning patients.** If the desk links the new visit to an existing patient account (same person), the
  receipt has `{ "username": "P-482913", "temporaryPassword": null, "isNew": false }` and the patient signs in with
  their own password. Matching a person to an account is a desk decision, never automatic from the mobile number.
- **Sign-in** uses A1 (`POST /api/auth/login`) with `role: "patient"` in the response user. `GET /api/auth/me`
  for a patient returns `{ "user": { "id", "name", "role": "patient", "mustChangePassword": false, "visitIds": ["SYN-OPD-…"] } }`
  (newest first).
- **Changing the password** is A4, the same as staff. For patients it is **offered, not forced**
  (`mustChangePassword: false`): the patient home shows "Change your password" until they do.
- **Forgotten password:** `POST /api/patients/[username]/password` (desk, admin) → `{ "temporaryPassword": "…" }`
  shown once; ends that patient's sessions. The desk checks the person in front of them first.
- **Scope.** A patient session can read and write only that patient's own visits (plan, playback, teach-back,
  care questions, bridge, token status). `403` on any other visit and on every staff endpoint.
- **Lockout** as A1: 5 failures in 15 minutes per ID and per client address.
- Patient session length: 12 hours absolute, 30 minutes idle (shared phones and kiosks).

The previous secret-link design (`/p/[secret]`, `POST /api/patient-access`, `POST /api/visits/[id]/patient-link`) is
**withdrawn**.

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
  `status`: `draft` \| `approved`. **Consent text, English included, is `draft` until the hospital approves the
  wording** (its legal or data-protection officer), not just a fluent speaker. A draft shows the draft badge and is
  allowed only in `synthetic` mode (A0). The desk can read it aloud from `spokenText`.
- The Phase 1 opening turn (`POST /api/registration/turn` with `exactText: ""` and no `sessionId`) gains
  `"consent": { "version": "2026-12-01", "language": "hi", "accepted": true }`. The server stores a consent record
  (version, language, time, session). **No consent → `422`, no session, nothing saved.** Every later turn on that
  session is allowed only after it.
- The registration screen is public (kiosk use), rate limited per device/IP. Staff-assisted registration
  (`desk` logged in) records the desk user on the consent record.

---

## A8. Access audit
Every staff read of a patient's visit, every patient-link access (role `patient`, no name) and every write is
logged: who, role, visit, action, time, allowed or denied. Failed logins are logged without the password. The
audit is append-only: no endpoint edits or deletes it, admins included. It never contains patient text, secrets or
passwords.
- `GET /api/admin/audit?visitId=&userId=&from=&to=&cursor=` (admin) →
  `{ "events": [ { "at", "userId", "userName", "role", "visitId", "action", "result": "allowed" | "denied" } ], "next": "<cursor or null>" }`

---

## A9. Pages and who may open them
The server enforces this for both API routes **and** pages: the backend provides a server helper
`getSessionUser(): Promise<SessionUser | null>` (in `src/server/auth.ts`, usable from server components and
route handlers) so pages can redirect before rendering any patient data.

| Page | Who | Notes |
| --- | --- | --- |
| `/login` | anyone | One sign-in page for every role. Redirects to `next` (or the role's home) after login. |
| `/h/demo-ggh/register`, `/h/demo-ggh/ask` | anyone (kiosk) | Consent first (A7). |
| `/patient` (my visits), `/patient/[id]`, `/token/[id]` | the patient who owns `[id]`, or staff | Patient home lists their visits. |
| `/doctor` (worklist), `/doctor/[id]` | `doctor`, `admin` | |
| `/nurse` | `nurse`, `admin` | |
| `/desk/[id]`, `/case/[id]` | `desk`, `admin` (`doctor` read-only for `/case`) | Desk can re-issue patient links. |
| `/admin` (users, audit) | `admin` | |
| `/board` | anyone | Token numbers only, never names. |

Role homes after login: doctor → `/doctor`, nurse → `/nurse`, desk → `/nurse` (queue), admin → `/admin`, patient → `/patient`.

### A9a. Doctor worklist: `GET /api/doctor/visits?day=<YYYY-MM-DD>`
(doctor, admin) → `{ "visits": [ { "encounterId", "token", "department", "room", "name", "age", "sex", "problem", "status": "waiting" | "called" | "seen", "carePlan": "none" | "draft" | "published" | "stale" } ] }`,
in queue order (oldest token first), today by default. `status: "seen"` once the care plan has been published.
Opening a row goes to `/doctor/<encounterId>`. Each list read is audited.

---

## A10. Retention, deletion, encryption at rest, backups (backend)
- **Encryption at rest:** patient-identifying content (visit records, registration drafts, care questions, bridge
  text, uploaded documents) is encrypted field by field with AES-256-GCM, using `PAKKA_DATA_KEY` (32 bytes,
  from the environment or a secret store, never in git). The host disk must also be encrypted (BitLocker/LUKS);
  that is a deployment requirement, not something the app can check. Losing the key means losing the data.
- **Retention:** visits are kept for `PAKKA_RETENTION_DAYS` (set by the hospital's records policy; there is no
  built-in default in `real` mode, and it must be set). Unfinished registration drafts are deleted after 30 minutes.
  Expired sessions and patient links are purged hourly. Audit entries outlive the visits they describe and hold no
  patient text.
- **Erasure:** `DELETE /api/admin/visits/[id]` (admin, with a typed reason) removes the visit, its documents,
  questions, bridge turns and links. It keeps only an audit tombstone (visit id, who, when, reason; no patient
  data). This is used for a patient's erasure request, subject to the hospital's legal duty to keep records.
- **Backups:** `npm run backup` writes a consistent, encrypted snapshot (SQLite `VACUUM INTO`, then encrypted with
  the data key) to `PAKKA_BACKUP_DIR`. Run it daily, keep copies off the host, and test a restore at least monthly
  (`npm run restore -- <file>`). Backups follow the same retention.
- **Logs:** server logs never contain patient text, names, mobile numbers, secrets or passwords: only ids and error
  codes.

---

## Change log
| Date | Change |
| --- | --- |
| 2026-11-29 | Auth draft by frontend: A1–A9 on the backend's design (staff sessions, roles from session, patient link + mobile digits, consent before registration, access audit, page access, doctor worklist). |
| 2026-11-29 | Backend review: A0 data mode (synthetic default; real mode refuses to start without HTTPS, data key, an admin and approved consent); lockout rules; patient link hashed, 30-day life, revoked after 5 wrong digit attempts, QR-only on shared kiosks; consent needs hospital approval; append-only audit incl. patient-link access; worklist in queue order with `seen` = published; A10 encryption, retention, erasure, backups and logging. Accepted as drafted: public kiosk registration with rate limit and desk-assisted mode, desk home `/nurse`, `getSessionUser()` in `src/server/auth.ts`. |
| 2026-11-29 | (frontend, at the user's request) A6 replaced: patients get an ID and password at registration (temporary password shown once, change offered not forced, desk can reset), one login page for every role including `patient`; `/api/auth/me` gives patients `visitIds`; secret patient link withdrawn. |
