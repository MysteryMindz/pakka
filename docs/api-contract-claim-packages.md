# Pakka API contract: illustrative claim packages

**What it is:** each synthetic inpatient case is prepared against one **claim package**: a validated, illustrative
checklist of the clinical facts a doctor must confirm and the documents a Mitra must attach and review. Packages live in
`product/seed/rules/*.json`. Every package is marked `illustrative: true`, and its source must say it is **not an
official PM-JAY rule**. A rule that doesn't do both fails validation and is not loaded.

## Rules
1. **The package is chosen, never inferred.** The desk or an admin chooses it, or demo seed data sets it (only
   `SYN-IPD-001`, the illustrative angioplasty case). Dictation never selects a package. With no package there is no
   checklist, the desk shows "Choose the package", and no automatic handoff is sent.
2. **Synthetic only.** Packages, documents and sign-off work only for `SYN-` cases in synthetic data mode, until
   official package rules are loaded.
3. **Facts.** Each fact names a reviewed extractor (`implant_size_v1`, `eye_side_v1`, `iol_power_v1`,
   `delivery_mode_v1`, `birth_weight_v1`). Rule JSON can only name one; it never contains code or patterns. Every
   extractor proposes a value only when it is said outright:
   - sentence by sentence;
   - a sentence with doubt or negation is skipped;
   - different values in different sentences propose nothing;
   - no relative dates and no unit guessing.

   Fact kinds are fixed in the domain (`implant_detail`, `procedure_detail`, `delivery_detail`). Each needs a doctor to
   confirm it, and any change marks the prepared pack out of date.
4. **Documents.** Each document lists its accepted file types and its review fields. A review records every field in
   its own format, plus who reviewed it and when (encrypted). A reviewed field that disagrees with the confirmed fact it
   is compared to is a **conflict**.
5. **Changing the package** is a versioned, audited change that marks a prepared pack out of date.

## `POST /api/visits/[id]/claim-package`
Desk or admin, same-origin. `{ "ruleId": "cataract-iol-demo", "expectedRevision": 3, "actionId": "<uuid>" }` →
the command result (`encounter`, `invalidated`, `eventId`).
- `409` on a stale revision.
- `422` for an unknown package or a non-synthetic case.

The case's package appears in `GET /api/visits/[id]` as
`claimPackage: { ruleId, ruleVersion, selectedBy: { name, role }, at } | null`.

## Documents
- `POST /api/visits/[id]/attachments` (multipart) takes `documentId`. Older clients may leave it out only when the
  package has exactly one document.
- `POST /api/visits/[id]/attachments/[documentId]/review` takes
  `{ expectedRevision, actionId, actorRole: "mitra", values: { "<fieldId>": "…" }, reviewer }`. The older
  `reviewedValue` form is accepted only for a one-field document.

## Sign-off digest
`POST /api/visits/[id]/acknowledge` stores `recordDigest`: SHA-256 of the case ID, the package ID and version, every
required fact (value, status, fact revision, the doctor's exact source words) and every required document (file
hash, type, size, each reviewed field with reviewer and time). The record revision is left out, because the sign-off
itself advances it. `GET /api/visits/[id]/export` recomputes the digest and refuses (`409`) unless it matches
exactly. A sign-off made before digests existed has its pack marked out of date when the database opens, so the
doctor signs off again. The PDF lists the digest.

## Demo cases
| Case | Package | Starts with |
| --- | --- | --- |
| `SYN-IPD-001` | Angioplasty with one stent | package seeded |
| `SYN-IPD-002` | (desk chooses, e.g. cataract surgery with intraocular lens) | no package |
| `SYN-IPD-003` | (desk chooses, e.g. delivery) | no package |

`POST /api/demo/reset` (admin) takes an optional `{ "id": "SYN-IPD-002" }` (default `SYN-IPD-001`) and restores that
case, including its seeded package.
