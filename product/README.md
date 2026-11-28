# Pakka product build

This directory is the staged Next.js/TypeScript successor to the existing keyless claims demo in the repository root. It currently has a keyless main screen, a synthetic inpatient case, a source-linked fact API, and an initial doctor review screen. All names and cases in later stages will be synthetic.

## Baseline before migration

On 28 November 2026, `npm test` in the repository root passed 5/5 existing tests. The root app and its Docker Compose setup remain untouched until the new end-to-end core path is verified.

## Local development

Use Node.js 24.15 or newer. Install the pinned dependencies with `npm ci`, then run `npm run dev`. Use `npm run build`, `npm run typecheck`, `npm test`, and `npm run test:e2e` to verify the current slice. No API key is needed for the main screen. The browser test uses installed Chrome.

Open `/case/SYN-IPD-001` for the shared record, or `/doctor/SYN-IPD-001` to propose and confirm a synthetic implant-size fact. The doctor box accepts text from Wispr Flow when installed, but Wispr was not exercised by the automated test. The narrow phrase extractor proposes only explicit stent sizes; it does not validate real clinical text.

The implementation design is [here](../docs/superpowers/specs/2026-11-28-pakka-system-design.md), and the core task plan is [here](../docs/superpowers/plans/2026-11-28-pakka-core.md).
