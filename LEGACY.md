# Pakka legacy claims demo

The instructions below describe the original single-page demo. Its Docker command now needs `docker compose --profile legacy up --build legacy`; it runs on port 3002. The new product is the default service and is documented in [README.md](README.md).

> **New staged product build:** [`product/README.md`](product/README.md) documents the modular TypeScript successor. The root app below remains the working synthetic claims demo until the new core journey reaches parity. The [system design](docs/superpowers/specs/2026-11-28-pakka-system-design.md) credits the friend-supplied whole-hospital concept and maps its complete feature set.

Pakka is a **synthetic, keyless Round 2 prototype** for the Scaler × Wispr Flow hackathon. It demonstrates one PM-JAY angioplasty claim preparation loop: a doctor dictates a note, the app detects missing clinical details, asks one question aloud, checks the confirmed answer against a small rulebook, requires a stent sticker file, and gates clinician sign-off before a printable claim record is available.

This is a claim **preparation** tool. It does not submit claims, decide approval, verify uploaded document contents, or connect to the government portal. All displayed patient details are fictional.

## Start in one command

```sh
docker compose --profile legacy up --build legacy
```

Open <http://localhost:3002>. **No API keys or environment files are needed.** The server uses Node.js 22 in Docker. To run without Docker, use Node.js 22+ and `npm start`.

## Demo path

1. Open the fictional Ramesh case. The dictated note already says angioplasty and one stent, but brand, size and sticker are red.
2. Click **Play question aloud**. Dictate into **Doctor's answer** using Wispr Flow or the browser mic: `Brand Xience, size 3 by 18 millimetres.`
3. Review the text and click **Confirm exact text**. Brand and size turn green. The sticker remains red.
4. Attach any synthetic PDF, PNG or JPEG under 2 MB as the demo sticker. Attachment presence turns green; actual contents are not verified.
5. Enter a fictional doctor name and registration number, sign, then print/save the prepared record as PDF. The Mitra would separately file through the existing government portal.
6. Click **Reset case** to rehearse again.

If browser dictation or spoken playback is unavailable, the visible question and editable text fields preserve the workflow. Wispr Flow can dictate into the focused fields; there is no Wispr developer API integration in this prototype. Browser microphone speech recognition may use the browser vendor's speech service. Do not enter real patient information.

## What the code checks

The illustrative subset in [`public/rules/angioplasty.json`](public/rules/angioplasty.json) names its source and version. [`public/core.mjs`](public/core.mjs) extracts only explicit phrases, preserves their exact source sentence, and checks required clinical fields and file presence. A detected answer is amber until confirmed. A spoken claim that a sticker is attached cannot make the sticker green. Sign-off gates the printable pack.

The source is the [NHA Health Benefit Package 2.2 manual](https://nha.gov.in/img/resources/HBP-2.2-manual.pdf), but this small subset **is not a complete or authoritative PM-JAY package rule**. The 7-day clock is a demo reminder, not an automatic rejection decision. State-specific rules and actual claim acceptance need separate validation.

## Test

```sh
npm test
```

These tests cover literal extraction, explicit answer confirmation, document separation, missing numbers, and overdue display. The app uses only Node built-ins, HTML, CSS and browser APIs. There are no external package dependencies or secrets.

## Prototype limits

- One synthetic case and one illustrative package subset; no real claim data.
- File presence is checked, not document authenticity or contents. Files remain in browser memory and are cleared on refresh.
- Extractor expects the explicit phrase `Brand ... , size ...`; it does not infer details from free-form medical speech.
- Browser speech recognition support varies. Wispr Flow is the preferred dictation path when installed.
- No portal integration, multi-user system, production security review, or medical validation.
