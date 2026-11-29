# Pakka API contract (Phase 1: voice and language foundation)

**Status:** agreed contract for the backend (`be/*`) and frontend (`fe/*`) branches.
**Rule:** change this file first, commit it, and tell the other side. Code follows the contract, never the
other way round.

All endpoints:
- live under `product/src/app/api/`, run on the Node.js runtime, and return JSON unless stated;
- send `Cache-Control: no-store`;
- report errors as `{ "error": "<plain English message>" }` with a 4xx/5xx status;
- accept **synthetic demo data only**. Never send real patient details.

Language codes are Pakka codes. **The prototype supports only `en`, `hi` and `ta`.** More languages
(`te`, `bn`, `or`, …) are added after the prototype is complete. Never hard-code the list: always read
`GET /api/languages`. The browser speech tag for each is in `bcp47` (for example `hi-IN`, `ta-IN`).

---

## 1. `GET /api/config`
Which optional providers are switched on. The frontend shows the demo banner when `demoMode` is true.

```json
{
  "demoMode": true,
  "providers": { "ai": "rules", "stt": "browser", "tts": "browser" }
}
```
| Field | Values | Meaning |
| --- | --- | --- |
| `demoMode` | boolean | `true` when no AI key is set. The banner says "Demo mode: no AI keys; rule-based answers". |
| `providers.ai` | `"claude"` \| `"rules"` | Who extracts fields and translates. |
| `providers.stt` | `"sarvam"` \| `"browser"` | `browser` → use `SpeechRecognition` and typing; `/api/stt` returns 501. |
| `providers.tts` | `"sarvam"` \| `"browser"` | `browser` → use `speechSynthesis`; `/api/tts` returns 204. |

---

## 2. `GET /api/languages`
```json
{
  "default": "en",
  "languages": [
    {
      "code": "hi",
      "bcp47": "hi-IN",
      "name": "Hindi",
      "nativeName": "हिन्दी",
      "script": "Devanagari",
      "status": "draft",
      "reviewedBy": null,
      "speech": { "serverStt": false, "serverTts": false }
    }
  ]
}
```
- `status`: `"reviewed"` or `"draft"`. **Draft** → the frontend shows a small "Draft translation" badge next
  to the language and on translated text. Clinical playback is refused for draft packs (Phase 2).
- `speech.serverStt` / `serverTts`: `true` only when Sarvam is configured **and** supports that language.
  When `false`, use the browser (if it has a voice/recogniser for `bcp47`) or text only.
- Browser support is decided in the browser, not here.

---

## 3. `GET /api/i18n/[code]`
UI text for one language. 404 if the code is unknown.

```json
{
  "code": "hi",
  "status": "draft",
  "ui": {
    "welcome": "नमस्ते। अपनी भाषा में बोलिए, या नीचे भाषा चुनिए।",
    "chooseLanguage": "भाषा चुनें",
    "speak": "बोलें",
    "stop": "रुकें",
    "listening": "सुन रहे हैं…",
    "typeHere": "यहाँ लिखें",
    "send": "भेजें",
    "reviewWords": "भेजने से पहले शब्द जाँच लें।",
    "fromYourWords": "आपके शब्दों से",
    "readbackTitle": "क्या यह सही है?",
    "yesCorrect": "हाँ, सही है",
    "changeSomething": "कुछ बदलें",
    "whichToChange": "क्या बदलना है?",
    "switchedTo": "ठीक है, अब मैं {language} में बात करूँगा।",
    "notHeard": "माफ़ कीजिए, फिर से बोलिए।",
    "micUnavailable": "माइक उपलब्ध नहीं है। कृपया लिखें।",
    "voiceUnavailable": "इस भाषा की आवाज़ उपलब्ध नहीं है। लिखा हुआ पढ़ें।",
    "emergencyTitle": "आपातकालीन सहायता",
    "draftBadge": "अनुवाद की समीक्षा बाकी है",
    "demoBanner": "डेमो: केवल काल्पनिक जानकारी डालें।",
    "tokenTitle": "आपका टोकन",
    "fieldLabels.name": "नाम",
    "fieldLabels.age": "उम्र",
    "fieldLabels.sex": "लिंग",
    "fieldLabels.mobile": "मोबाइल",
    "fieldLabels.location": "इलाका और राज्य",
    "fieldLabels.problem": "समस्या",
    "fieldLabels.duration": "कब से",
    "hearAgain": "फिर से सुनें",
    "stillNeeded": "अभी बाकी है",
    "filledCount": "{total} में से {filled} भरे गए",
    "newWordsFor": "{field} के लिए नए शब्द बोलिए या लिखिए।",
    "cancel": "रद्द करें",
    "gettingToken": "टोकन बन रहा है…",
    "sessionExpired": "फ़ॉर्म का समय खत्म हो गया। फिर से शुरू कर रहे हैं।",
    "connectionError": "अस्पताल सिस्टम से जुड़ नहीं पाए। फिर से कोशिश कीजिए।"
  }
}
```
English for the keys added on 2026-11-29: `hearAgain` "Hear again", `stillNeeded` "Still needed",
`filledCount` "{filled} of {total} filled", `newWordsFor` "Say or type the new {field}.", `cancel` "Cancel",
`gettingToken` "Getting your token…", `sessionExpired` "This form timed out. Starting again.",
`connectionError` "Could not reach the hospital system. Please try again."
- Placeholders in `{braces}` are filled by the frontend (`{language}` = the new language's `nativeName`).
- Every pack has **every key** (a backend test enforces this). The frontend may ask for new keys by editing
  this list.
- Question wording is **not** here: it arrives in `nextQuestion.text` from the turn endpoint.

---

## 4. `POST /api/stt`
Server speech-to-text (Sarvam). **Optional.**

Request: `multipart/form-data`
| Part | Type | Notes |
| --- | --- | --- |
| `audio` | file | `audio/webm`, `audio/ogg`, `audio/wav` or `audio/mp4`; 1 KB–2 MB; ≤ 30 s. |
| `languageHint` | text | A Pakka code, or `auto`. |

Responses:
- `200` `{ "text": "मेरा नाम रमेश है", "language": "hi", "provider": "sarvam" }`
  (`language` is `null` if the provider could not tell)
- `501` `{ "error": "Server speech recognition is not configured", "provider": "none" }`: **the normal
  no-key case**. Fall back to browser `SpeechRecognition` with the language's `bcp47`, else typing.
- `422` bad or oversized audio. `502` provider failed or timed out: fall back the same way as 501.

The transcript is a **proposal**: the frontend shows it in the text box for the patient to check before
it's sent to `/api/registration/turn`.

---

## 5. `GET /api/tts?lang=<code>&text=<urlencoded>`
Server text-to-speech (Sarvam). **Optional.** `text` ≤ 500 characters.
- `200` `audio/wav` bytes.
- `204` (empty): not configured or language not supported → use `speechSynthesis` with `bcp47` if
  `getVoices()` has a matching voice, otherwise show text only with `ui.voiceUnavailable`.
- `400` text missing or too long; `502` provider failed (treat like 204).

Always show the text on screen as well; audio is never the only channel.

---

## 6. `POST /api/registration/turn`
One patient sentence in, updated form out. The **server** now owns the form (field order, parsing, danger
check, language switching). The browser no longer imports `domain/registration`.

Request:
```json
{
  "sessionId": "c7e1…",
  "language": "ta",
  "exactText": "My name is Ramesh Nayak, I am 45, fever for 3 days",
  "field": null,
  "sttLanguage": null,
  "actionId": "0f3c2a1e-…"
}
```
| Field | Required | Notes |
| --- | --- | --- |
| `sessionId` | no | Omit or `null` on the first turn; the response gives one. |
| `language` | yes | The language currently selected on screen. |
| `exactText` | yes | 1–300 chars: exactly what was heard/typed **after** the patient reviewed it. |
| `field` | no | Set **only** to correct one field ("Change something" → pick a field). Then only that field is replaced. |
| `sttLanguage` | no | Language reported by `/api/stt`, used as a detection hint. |
| `actionId` | yes | A new UUID per send; resending the same one returns the same result (double-tap safe). |

The first call may send `exactText: ""` with no `sessionId` to just open a session and get the first question
(the only case where empty text is allowed).

**Language picked on screen:** send `exactText: ""` **with** the existing `sessionId` and the new `language`.
The server changes the session language, keeps every field, sets `switched: true` (if it changed) and returns the
current `nextQuestion` (or `readback`) in the new language. No field is parsed, and no audit turn is recorded
beyond the language change.

Response `200`:
```json
{
  "sessionId": "c7e1…",
  "language": "ta",
  "switched": false,
  "fields": {
    "name": { "value": "Ramesh Nayak", "display": "Ramesh Nayak", "exactText": "My name is Ramesh Nayak, I am 45, fever for 3 days", "language": "ta" },
    "age": { "value": "45", "display": "45", "exactText": "My name is Ramesh Nayak, I am 45, fever for 3 days", "language": "ta" }
  },
  "filledThisTurn": ["name", "age", "problem", "duration"],
  "nextQuestion": { "field": "sex", "text": "<question in the session language>" },
  "error": null,
  "warning": null,
  "readback": null,
  "extractor": "rules"
}
```
| Field | Meaning |
| --- | --- |
| `language` | The session language **after** this turn. Always speak/show the next text in this language. |
| `switched` | `true` when this turn changed the language (an explicit request like "Hindi mein bolo", or a confident ≥3-word sentence in another language). Show/speak `ui.switchedTo`. Filled fields are always kept. |
| `fields` | Every filled field so far. Field keys: `name`, `age`, `sex`, `mobile`, `location`, `problem`, `duration`. **Show `display`** (in the session language, e.g. sex `"female"` → `"महिला"`, duration `"3 days"` → `"3 दिन"`); `value` is the canonical form staff screens use. Show `exactText` under "From your words". `language` is the language that answer was spoken in. |
| `filledThisTurn` | Fields set by this sentence; highlight them. |
| `nextQuestion` | `null` when every required field is filled (then `readback` is set) or when `warning` is set. |
| `error` | A message in the session language when the sentence filled nothing (for example an age outside 0–120). Show it and keep the same question. |
| `warning` | Danger phrase detected: `{ "message": "<emergency text in session language>", "alertId": "…" }`. The server has **already created** the nurse alert. Show the emergency screen and stop the form. Correcting is still allowed via `field: "problem"`. |
| `readback` | When complete: `{ "text": "<display text>", "spokenText": "<text with digits spaced for speech>" }`. |
| `extractor` | `"claude"` or `"rules"`; for the debug label only. |

At the read-back:
- "Yes, correct" → call **§7** (register).
- "Change something" → the patient picks a field; send its new words with `field` set.

Errors: `404` unknown/expired `sessionId` (sessions last 30 minutes: start a new one), `422` invalid input.

---

## 7. `POST /api/registration`
Creates the visit and token from a **completed session**. (The old `{ answers }` body stays supported for
existing tests but new screens use `sessionId`.)

Request:
```json
{ "sessionId": "c7e1…", "actionId": "5b0d…", "syntheticAcknowledged": true }
```
Response `201` (unchanged receipt, plus `language`):
```json
{
  "encounterId": "SYN-OPD-…",
  "token": "GM-001",
  "department": "General Medicine",
  "room": "Demo Room 14",
  "reviewNeeded": true,
  "day": "2026-11-30",
  "language": "ta"
}
```
`422` if the session isn't complete, has a warning, or `syntheticAcknowledged` is not `true`.
Token status, queue, call-next and safety-alert endpoints are **unchanged** from `main`.

---

## Change log
| Date | Change |
| --- | --- |
| 2026-11-29 | Phase 1 contract created. |
| 2026-11-29 | Prototype languages limited to `en`, `hi`, `ta`; others come after the prototype. |
| 2026-11-29 | (frontend) §6: empty `exactText` with a `sessionId` re-asks in the picked language. §3: new UI keys `hearAgain`, `stillNeeded`, `filledCount`, `newWordsFor`, `cancel`, `gettingToken`, `sessionExpired`, `connectionError`. |
| 2026-11-29 | (backend) Implemented the frontend's §3 keys and §6 re-ask. Fixed Hindi `filledCount` order to `"{total} में से {filled} भरे गए"` (the earlier text swapped the numbers). Tamil text for the new keys is in the pack (draft). |
| 2026-11-29 | (backend) §6 field objects gain `display`. Behaviour notes: without an AI key one turn fills only the asked field (one question at a time); with a key one sentence may fill several. Mixed-in English health words ("fever and cough") do not switch the language. |
