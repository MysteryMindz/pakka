# Pakka API contract: assisted intake (B10)

**Status:** written by the backend (2026-11-29), implemented on `be/phase4`. Adds to `docs/api-contract.md` §7 (registration
turns), `POST /api/registration`, and A7 consent in `docs/api-contract-auth.md`.

**What it is:** a patient who cannot use the kiosk or their phone is registered at the desk, or by a nurse. Often a relative
or caregiver answers the questions and gives consent for them. The record must say who helped and who answered.

Rules:
1. **Who helped comes from the login only**: the signed-in desk, nurse or admin on that device. It is never taken from the
   request. A kiosk with nobody signed in records no helper.
2. **Who answered is said explicitly.** If nothing is sent, the patient answered and consented themself. A representative
   is recorded by name and relation. The name is encrypted at rest, like the patient's.
3. **A staff device never signs the patient in.** `signIn: true` is ignored while a staff member is signed in, because it
   would replace the staff member's own login. The patient ID and temporary password are still returned once, to give to
   the patient.

---

## I1. Who answered: `assistance`
```json
{ "answeredBy": "representative", "representative": { "name": "Suresh Kumar", "relation": "child" } }
```
- `answeredBy`: `"patient"` (default) or `"representative"`.
- `representative` (only with `"representative"`): `name` 2–80 letters; `relation` one of `spouse`, `parent`, `child`,
  `sibling`, `other_relative`, `friend`, `caregiver`, `other`. The screen shows these in the patient's language.
- Sent on the **opening** registration turn (`POST /api/registration/turn` with no `sessionId`, next to `consent`), or in the
  one-shot `POST /api/registration` body. On a later turn it is refused (`422`).
- The consent shown is the same text; the representative accepts it on the patient's behalf. Invalid `assistance` → `422`,
  and nothing is saved.

## I2. What the record says: `intake`
`POST /api/registration` responses (both flows) and the doctor's worklist rows (`GET /api/doctor/visits`) gain:
```json
"intake": {
  "assistedBy": { "name": "Desk Anu", "role": "desk" },
  "answeredBy": "representative",
  "representative": { "name": "Suresh Kumar", "relation": "child" }
}
```
- `assistedBy` is `null` for self-service (kiosk or own phone).
- `intake` is `null` for visits that have no consent record (visits created before consent existed).
- `POST /api/registration` also returns `"signedIn": true | false`, so the screen knows whether to show the patient's
  pages or the "give these details to the patient" card.

---

## Change log
| Date | Change |
| --- | --- |
| 2026-11-29 | First version by the backend: I1–I2. |
