# Pakka hospital arrival: first operational slice

The core doctor, patient, and Mitra visit is working. The next feature group comes from B1, B3, B9, and B10 of the friend-supplied plan. This document tracks the order of implementation; it does not claim the later modules are finished.

## Slice 1: Voice-led synthetic OPD registration and token

- A patient enters one answer at a time through a speech-capable field or typing fallback. The exact submitted text is retained as the field source.
- Validate required name, age, sex, mobile, location, complaint, and duration without guessing. Read the completed form back and allow correction before confirmation.
- Block a small, explicit danger-phrase set with a visible instruction to seek human emergency help; log no automatic diagnosis or dispatch. Tests cover a phrase the list does and does not catch.
- Server confirmation creates a separate synthetic OPD encounter and one department token transactionally. Duplicate action IDs return the same token; a double tap cannot issue two. OPD does not create a PM-JAY claim.
- Show the token and room on a patient page. The room is synthetic facility data, not a live hospital feed.

## Slice 2: Staff-owned queue

- Nurse view lists tokens without names on the public board. Staff may call next or reroute with an audited action and stale-revision check.
- Patient token screen reflects the queue state and shows an estimated wait only when staffed count and service-rate inputs are current; otherwise say the wait is unknown.
- Browser test spans registration, nurse call, patient update, and reset.

## Slice 3: Voice guide and warning handoff

- Add reviewed directions from hospital data, source/version shown.
- A danger warning reaches an actual nurse inbox, and a staff acknowledgment closes it. Keyword matching is explicitly incomplete.
- Add reviewed Tamil/Hindi/Odia phrase packs and real device checks before calling the experience multilingual. Browser speech APIs remain capability-dependent; Wispr Flow is a focused-field dictation path, not an API integration.

## Gates

No real patients. No real government eligibility, token, clinical triage, or queue feeds. Each slice needs domain/server tests, one browser journey, a production build, and a restart persistence check. Docker smoke remains pending because Docker is unavailable in this workspace.

## Current state

Slices 1 and 2 now have working English demo paths: source-linked registration, explicit read-back and correction, a synthetic OPD token, staff call-next, patient status, and a name-free board. Spoken English digit words and per-digit mobile read-back are implemented. The browser recognition path was simulated; real audio was not tested. The queue has no authenticated staff, status completion, rerouting, or real wait estimate. Slice 3 has only the visible limited danger warning; nurse acknowledgment, directions, and reviewed language packs remain. Unit/service tests **48/48**, eight browser journeys, TypeScript, and the production build passed for the implemented scope. A production-server restart preserved a called token and queue revision. Docker and fresh-clone checks remain unverified.

Update, 29 November: the limited danger warning now creates a synthetic nurse inbox alert with explicit acknowledgment and delivery-failure messaging. The fictional hospital Ask page answers from a versioned information file. A separate current-instruction question flow answers narrow care-plan questions and saves unsupported ones for the doctor. Speech recognition is simulated in browser tests; real Tamil/Hindi/Odia, directions, authentication, and live systems remain open. GitHub Actions verified the published baseline on Linux, including keyless Docker Compose startup and browser journeys; the new care-question slice needs its own post-push CI run.
