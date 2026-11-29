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
- **Everyone signs in the same way: an ID and a password** (staff and patients alike, one `/login` page). After
  login the app shows who is signed in (name and role: doctor, nurse, desk, admin or patient), and each role
  sees only what it is allowed to.
- Frontend behaviour: `401` → go to `/login?next=<current path>`; `403` → "You don't have access to this page."
  with a link home. Never show a stack trace.

---

## A1. Login for everyone: `POST /api/auth/login`
```json
{ "username": "dr.meera", "password": "…" }
```
`username` is the staff username, or the **patient ID** (for example `P4821937`). For a patient's
password, spaces are ignored (temporary passwords are shown grouped as `4821 9370`).
- `200` `{ "user": { "id": "u_12", "name": "Dr Meera Rao", "role": "doctor", "mustChangePassword": false } }` and the
  session cookie.
- `401` `{ "error": "Wrong username or password." }` (the same message whether the user exists or not).
- `429` after repeated failures (lockout), with `retryAfterSeconds`. Lockout: 5 failures in 15 minutes per
  username, and separately per client address.
Roles: `doctor` \| `nurse` \| `desk` \| `admin` \| `patient`. Usernames are case-insensitive. Passwords are hashed with
scrypt and never logged or returned. Sessions: 8 h absolute, 30 min idle; logging in again replaces the old session
cookie.

## A2. `POST /api/auth/logout`
`204`. Clears the server session and the cookie. Safe to call when already logged out.

## A3. `GET /api/auth/me`
`200` `{ "user": { "id", "username", "name", "role", "mustChangePassword" } }`, or `401`. Called by every signed-in page on
load to show who is signed in ("Dr Meera Rao · Doctor", "Ramesh Nayak · Patient") and a Log out button.
For a patient it also has
`"visits": [ { "encounterId": "SYN-OPD-…", "token": "GM-012", "day": "2026-12-01" } ]` (newest first); the
patient ID is `username`, so `me` returns `username` for everyone. The
patient's home is `/patient/<newest encounterId>`.

## A4. `POST /api/auth/password`
`{ "currentPassword": "…", "newPassword": "…" }` → `204`. `newPassword` ≥ 10 characters for staff, ≥ 8 for
patients. Patients may change their password whenever they like; they are not forced to. `422` with a plain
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

## A6. Patient ID and password (replaces the patient link)
At registration the server creates a **patient account** and the receipt (Phase 1 §7) gains:
```json
{ "patientAccount": { "username": "P-4821937", "temporaryPassword": "4821 9370", "isNew": true } }
```
- `username` (the **patient ID**): `P-` + 7 random digits, unique, case-insensitive. It is never the mobile number.
  Easy to read aloud and write down.
- `temporaryPassword`: 8 random digits, shown grouped in fours. Digits are easier than mixed characters for
  low-literacy patients and keypad phones; the lockout makes guessing them impractical. It is stored only as a
  scrypt hash and **returned this one time**. A repeated confirm with the same `actionId` returns
  `"temporaryPassword": null`. Show the ID and password in large type with a Print button. On a **shared kiosk**
  clear them after 2 minutes or on "Done"; on the patient's own phone (QR poster flow) they may stay on screen.
- **Returning patients:** never matched automatically (a family may share one mobile). The desk links the new
  visit to the existing account: `POST /api/visits/[id]/patient-account` `{ "username": "P-4821937" }` (desk,
  admin; same-origin) → `{ "patientAccount": { "username", "temporaryPassword": null, "isNew": false } }`. The
  account created for this visit at registration, if never used, is removed.
- The patient signs in at `/login` with that ID and password (A1), then may change the password (A4, ≥ 8
  characters). This is offered, not forced (`mustChangePassword: false`); the patient home may show a reminder.
  Lockout (5 failures) protects patient IDs exactly like staff usernames. Sessions follow A1 (8 h, 30 min idle).
- **What a patient may do:** only their own visits. Read their care plan (patient view), playback, token and
  queue status; send their teach-back attempt; ask care questions; use the bridge as `patient`. `403` on any
  other visit and on every staff endpoint. Patients never appear in `GET /api/admin/users`.
- **Forgotten password:** `POST /api/patients/[username]/password` (desk, admin; same-origin) →
  `{ "patientAccount": { "username": "P-4821937", "temporaryPassword": "5307 1188", "isNew": false } }`. The old
  password stops working and the patient's sessions end. The desk checks identity in person first.
- Test accounts: `npm run create-user -- --role patient --name "…" --visit <encounterId>` creates a patient
  account linked to an existing visit (the password comes from `PAKKA_NEW_PASSWORD`, as for staff). Journeys may
  also register a patient and use the receipt's `temporaryPassword`.
- SMS one-time codes may replace the printed password later, once an SMS provider is configured.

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
- Live response fields: `version`, `language`, `status`, `approvedBy`, `title`, `sections[4]` (heading, text),
  `acceptLabel`, `declineLabel`, `declinedText` (show it and send the patient to the desk when they decline),
  `spokenText`. A turn that fails the consent check returns `422 { "reason": "consent_required" }`, and a kiosk over
  its limit (30 new registrations per device per hour; desk-assisted ones are not counted) returns `429` with
  `retryAfterSeconds`. The one-shot `POST /api/registration` with `answers` also needs `consent` (same shape) while
  logins are enforced.
- The Phase 1 opening turn (`POST /api/registration/turn` with `exactText: ""` and no `sessionId`) gains
  `"consent": { "version": "2026-12-01", "language": "hi", "accepted": true }`. The server stores a consent record
  (version, language, time, session). **No consent → `422`, no session, nothing saved.** Every later turn on that
  session is allowed only after it.
- The registration screen is public (kiosk use), rate limited per device/IP. Staff-assisted registration
  (`desk` logged in) records the desk user on the consent record.

---

## A8. Access audit
Every staff read of a patient's visit, every patient sign-in and patient read of their visit (role `patient`) and every write is
logged: who, role, visit, action, time, allowed or denied. Failed logins are logged without the password. The
audit is append-only: no endpoint edits or deletes it, admins included. It never contains patient text, secrets or
passwords.
- `GET /api/admin/audit?visitId=&userId=&from=&to=&cursor=` (admin) →
  `{ "events": [ { "at", "userId", "userName", "role", "visitId", "action", "result": "allowed" | "denied", "detail": "<short JSON text or null>" } ], "next": "<cursor or null>" }`
  (`detail` added 2026-11-29 for hospital content events, see api-contract-content.md C9; never patient data.)

---

## A9. Pages and who may open them
The server enforces this for both API routes **and** pages: the backend provides a server helper
`getSessionUser(): Promise<SessionUser | null>` (in `src/server/auth.ts`, usable from server components and
route handlers) so pages can redirect before rendering any patient data.

| Page | Who | Notes |
| --- | --- | --- |
| `/login` | anyone | Redirects to `next` (or the role's home) after login. |
| `/h/demo-ggh/register`, `/h/demo-ggh/ask` | anyone (kiosk) | Consent first (A7). |
| `/patient/[id]`, `/token/[id]` | the signed-in patient whose visit `[id]` is, or staff | Patient home after login. |
| `/account/password` | anyone signed in | Change your own password. |
| `/doctor` (worklist), `/doctor/[id]` | `doctor`, `admin` | |
| `/nurse` | `nurse`, `admin` | |
| `/desk/[id]`, `/case/[id]` | `desk`, `admin` (`doctor` read-only for `/case`) | Desk can re-issue patient links. |
| `/admin` (users, audit) | `admin` | |
| `/board` | anyone | Token numbers only, never names. |

Role homes after login: doctor → `/doctor`, nurse → `/nurse`, desk → `/nurse` (queue), admin → `/admin`,
patient → `/patient/<newest visit>`.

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
- **Erasure:** `DELETE /api/admin/visits/[id]` (admin, same-origin) with body `{ "reason": "…" }` (5–500
  characters) → `{ visitId, erased: true, removedPatientAccount }`; `404` if unknown, `422` without a reason. It
  removes the visit record, outputs, events, action log, documents, acknowledgments, questions, bridge turns,
  registration and queue rows, consent, the registration draft, and the patient-account link (and the patient
  account itself when it has no other visit). It keeps only a tombstone (visit id, who, when, encrypted reason)
  and an audit entry `visit.erased`. This is used for a patient's erasure request, subject to the hospital's
  legal duty to keep records. Retention erasures are audited as `visit.erased_by_retention`.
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
| 2026-11-29 | (backend) A10 live: AES-256-GCM field encryption with `PAKKA_DATA_KEY`; hourly housekeeping (abandoned drafts, expired sessions, `PAKKA_RETENTION_DAYS`); admin erase endpoint; `npm run backup` / `npm run restore` (always encrypted, integrity-checked). Real mode lists everything still missing at startup, including the code change to non-`SYN-` ids. |
| 2026-11-29 | **User decision:** everyone signs in with an ID and password, patients included. A6 is now a patient account (patient ID + temporary password at registration, changeable, desk reset, desk links returning patients) instead of the `/p/[secret]` link and mobile-digits check, which are dropped. Merged from the frontend's 241dfaf and the backend's draft: `patientAccount {username, temporaryPassword, isNew}`, `P-` + 7 digits, 8-digit temporary password, reset at `/api/patients/[username]/password`, `me` returns `username` and patient `visits`. |
| 2026-11-29 | Backend review: A0 data mode (synthetic default; real mode refuses to start without HTTPS, data key, an admin and approved consent); lockout rules; patient link hashed, 30-day life, revoked after 5 wrong digit attempts, QR-only on shared kiosks; consent needs hospital approval; append-only audit incl. patient-link access; worklist in queue order with `seen` = published; A10 encryption, retention, erasure, backups and logging. Accepted as drafted: public kiosk registration with rate limit and desk-assisted mode, desk home `/nurse`, `getSessionUser()` in `src/server/auth.ts`. |
