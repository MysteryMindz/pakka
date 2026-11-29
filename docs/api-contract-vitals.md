# Pakka API contract: nurse vitals by voice (B10)

**Status:** written by the backend (2026-11-29), implemented on `be/phase4`. The frontend reviews it: if the nurse screen
needs a different shape, say so before building around it. The backend's wording wins on server behaviour.

**What it is:** the nurse says or types the readings in one go, for example "BP 130 by 80, pulse 88, temperature 99.4, SpO2 97,
weight 62 kg". The server splits them into readings and shows them back. The nurse checks them and saves. The doctor sees the
latest readings, with any reading outside the usual adult range marked for attention.

Rules:
1. **Nothing is guessed.** A reading is taken only when its name and its number are both said. A hedge ("about", "around",
   "maybe", "लगभग", "शायद", "சுமார்") refuses that reading. The same reading said twice with different numbers refuses both.
   Words that are not a reading come back as `unparsed`; they are never stored as a reading.
2. **Impossible numbers are refused** (for example BP 80/130, SpO2 120, pulse 500), so a mis-hearing cannot become a record.
3. **The nurse confirms before saving.** Saving sends the exact words and the readings the nurse saw. The server parses
   the words again and refuses if they differ, so what is stored is exactly what the words say.
4. **Ranges are labels, not diagnoses.** They use usual adult ranges and are applied only when the visit's registered age is
   18 or over. For children, or when the age is unknown, no range flags are given (`rangeChecked: false`).
5. Readings are patient data: encrypted at rest, never in the audit, and removed with the visit.

Common rules from the other contracts apply (JSON, `Cache-Control: no-store`, `{ error }` messages, same-origin writes,
401/403 from the session, `reason` codes).

---

## V1. A reading
```json
{
  "kind": "bp",
  "value": "130/80",
  "unit": "mmHg",
  "unitSaid": false,
  "exactText": "BP 130 by 80",
  "flag": "high",
  "flagText": "Above the usual adult range (under 140/90). For the doctor; not a diagnosis."
}
```
| `kind` | Said as (any of these languages) | `value` | `unit` | Refused unless |
| --- | --- | --- | --- | --- |
| `bp` | BP, blood pressure, बीपी, பிபி; then `130/80`, `130 by 80`, `130 over 80` | `"130/80"` | `mmHg` | 50–300 over 20–200, top above bottom |
| `pulse` | pulse, heart rate, HR, PR, नब्ज़, नाड़ी, நாடி, பல்ஸ் | `"88"` | `/min` | 20–250 |
| `temperature` | temp, temperature, तापमान, बुखार, வெப்பநிலை, டெம்பரேச்சர் | `"99.4"` | `°F` or `°C` | 90–110 °F or 32–43 °C |
| `spo2` | SpO2, oxygen, saturation, sats, ऑक्सीजन, ஆக்சிஜன் | `"97"` | `%` | 50–100 |
| `rr` | RR, respiratory rate, respiration, breathing rate, सांस, சுவாசம் | `"18"` | `/min` | 4–60 |
| `weight` | weight, wt, वजन, வெயிட், எடை | `"62"` | `kg` | 1–300 |
| `height` | height, ht, लंबाई, உயரம் | `"158"` | `cm` | 30–250 |
| `sugar` | sugar, blood sugar, RBS, GRBS, glucose, शुगर, சுகர், சர்க்கரை | `"140"` | `mg/dL` | 20–700 |

- Numbers are digits (ASCII or Indian-script digits), as speech-to-text writes them. Number words are not read.
- `unitSaid` is false when the nurse did not say the unit. For temperature the unit then follows from the number (90–110 is
  °F, 32–43 is °C; these never overlap); any other number is refused. The screen shows the unit so the nurse can check it.
- `flag`: `"normal"` | `"high"` | `"low"` | `"urgent"` | `null` (null for weight and height, or when ranges are not applied).
  `"urgent"` means "tell the doctor now". `flagText` is the label for the screen (English; staff screens only).

Usual adult ranges used (normal / urgent):
| kind | normal | urgent when |
| --- | --- | --- |
| bp | under 140/90 and top at least 90 | top 180+ or bottom 120+, or top under 80 |
| pulse | 60–100 | over 130 or under 40 |
| temperature | under 100.4 °F (38 °C) and at least 95 °F (35 °C) | 104 °F (40 °C)+ or under 95 °F (35 °C) |
| spo2 | 95–100 | under 90 |
| rr | 12–20 | over 30 or under 8 |
| sugar | 70–200 | under 54 or over 400 |

## V2. Check the words: `POST /api/visits/[id]/vitals/parse`
Nurse or doctor. Body `{ "exactText": "BP 130 by 80, pulse 88, temp about 99" }` (1–500 chars). Writes nothing. →
```json
{
  "readings": [ { …V1… }, { …V1… } ],
  "problems": [ { "exactText": "temp about 99", "kind": "temperature", "message": "Say the exact reading, without \"about\"." } ],
  "unparsed": [],
  "rangeChecked": true,
  "urgent": false
}
```
`problems` are readings that were refused (hedge, impossible number, said twice, temperature without a clear unit). Saving is
refused while there are problems: the nurse corrects the words and checks again.

## V3. Save: `POST /api/visits/[id]/vitals`
Nurse or doctor. Body `{ "exactText": "…", "readings": [ { "kind", "value", "unit" } ], "actionId": "<uuid>" }` →
`201 { "record": …V5 record…, "latest": …V4… }`.
- `422 { reason: "problems", parse }` while V2 would report problems, or when there are no readings.
- `409 { reason: "readings_changed", parse }` when `readings` are not exactly what the words parse to (kind, value and unit,
  in order). The screen shows the fresh parse to check again.
- Same `actionId` again: the same record, no second save and no second audit entry.

## V4. Read: `GET /api/visits/[id]/vitals`
Doctor, nurse, admin, or the patient whose visit this is. →
```json
{
  "latest": [ { …V1…, "recordId": "…", "recordedAt": "…", "recordedBy": { "name": "Nurse Ravi", "role": "nurse" } } ],
  "records": [ …V5, newest first… ],
  "rangeChecked": true,
  "urgent": false
}
```
`latest` holds the newest reading of each kind from records that are not withdrawn, in V1 table order. `urgent` is true
when any of them is urgent.

## V5. A record, and withdrawing one
```json
{ "id": "…", "recordedAt": "…", "recordedBy": { "name": "Nurse Ravi", "role": "nurse" }, "exactText": "…",
  "readings": [ …V1… ], "withdrawn": null }
```
`POST /api/visits/[id]/vitals/[recordId]/withdraw` `{ "reason": "Wrong patient", "actionId": "<uuid>" }` (nurse or doctor;
reason 3–200 chars) → `200` the record, with `"withdrawn": { "at", "by": { name, role }, "reason" }`. A withdrawn record
stays in `records` (crossed out) but no longer counts in `latest`. Withdrawing twice changes nothing. To fix a reading,
withdraw it and save the right words.

## V6. Worklist and audit
- `GET /api/doctor/visits` rows gain `"vitals": { "recordedAt": "…", "flag": "urgent" | "outside_range" | "normal" | "not_checked" } | null`
  (null when no vitals are saved). `outside_range` means at least one high or low reading, `not_checked` means ranges were not
  applied (child or unknown age).
- Audit: `vitals.parse`, `vitals.saved`, `vitals.withdrawn`, `vitals.read`, with the visit and (for saves) the reading kinds
  only, never the numbers or the words.

---

## Change log
| Date | Change |
| --- | --- |
| 2026-11-29 | First version by the backend: V1–V6. |
