# Pakka product build

This directory is the staged Next.js/TypeScript successor to the existing keyless claims demo in the repository root. It currently contains only the new main screen. All names and cases in later stages will be synthetic.

## Baseline before migration

On 28 November 2026, `npm test` in the repository root passed 5/5 existing tests. The root app and its Docker Compose setup remain untouched until the new end-to-end core path is verified.

## Local development

Use Node.js 24.15 or newer. Install the pinned dependencies with `npm ci`, then run `npm run dev`. Use `npm run build` and `npm run typecheck` before claiming this app starts cleanly. No API key is needed for the main screen.

The implementation design is [here](../docs/superpowers/specs/2026-11-28-pakka-system-design.md), and the core task plan is [here](../docs/superpowers/plans/2026-11-28-pakka-core.md).
