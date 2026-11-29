# Pakka API contract: live updates (B3, B10 and every open screen)

**Status:** written by the backend (2026-11-29), implemented on `be/phase4`. The frontend reviews it.

**What it is:** one stream that tells an open screen when something it shows has changed. The screen then re-reads
through its usual endpoint. Examples: the waiting-hall board when a token is called, the nurse station when an alert
arrives, the doctor's worklist when vitals are saved, and a patient's guide or care plan when the doctor publishes.

Rules:
1. **Events carry no data.** Only the topic name and a version string. Everything shown still comes from the normal
   guarded endpoints, so the stream can never show a screen more than it may read.
2. A change made anywhere (another screen, another server process, a background job) reaches every open stream within
   about 2 seconds.
3. **A live screen does not keep a login alive.** The stream re-checks its session without counting as activity. When the
   session ends (logout, 30-minute idle, 8-hour limit, account disabled, role changed), the stream sends `expired` and closes.

---

## L1. `GET /api/events?topics=<topic>,<topic>`
Up to 8 topics, comma separated:
| Topic | Who may follow it | Changes when |
| --- | --- | --- |
| `queue` | anyone (the board is name-free) | a token is issued or called today |
| `content` | anyone | hospital content is published |
| `alerts` | nurse, doctor, admin | a nurse alert is raised or acknowledged |
| `worklist` | doctor, admin | today's visits change: registration, queue, care plan, vitals |
| `visit:<id>` | staff, or the patient whose visit this is (as `GET /api/visits/[id]`) | that visit's record, care plan, guide, vitals, bridge, questions, or its place in the queue |

Refusals happen before the stream opens: `422` unknown topics, `401` not logged in, `403` a topic you may not follow,
`503` too many open streams (the screen should fall back to refreshing every 30 seconds).

## L2. The stream (`text/event-stream`)
```
retry: 5000

event: ready
data: {"versions":{"queue":"3f9a…","visit:SYN-OPD-…":"b21c…"}}

event: change
data: {"topic":"queue","version":"77d0…"}

: ping

event: expired
data: {}
```
- `ready` comes once, with the version of each topic. Load the screen's data after `ready`, so nothing is missed in between.
- `change` means re-read that topic's data. Versions are opaque: compare them, never parse them.
- `: ping` every 25 seconds keeps proxies from closing the stream. Ignore it.
- `expired`: the login ended. Close the stream and go to `/login`. Do not reconnect.
- Browser use: `new EventSource('/api/events?topics=queue,alerts')` (same origin; the session cookie is sent).
  `EventSource` reconnects by itself after a network drop (`retry: 5000`). After reconnecting, a new `ready` arrives:
  re-read everything once.

---

## Change log
| Date | Change |
| --- | --- |
| 2026-11-29 | First version by the backend: L1–L2. |
