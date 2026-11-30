# Review instructions for the local demo repairs

## What this handoff contains

These repairs are on `codex/full-demo-audit`, based on `ca3a36b8fc725e2b1eadd6c6513af78630530b59`. The user authorized committing and pushing this separate branch after the local audit. Main is not merged and Render is not changed. The earlier patch ZIP is an alternative snapshot, not something to apply on top of this branch.

## Preferred GitHub handoff

From a clean clone:

```powershell
git fetch origin
git switch --track origin/codex/full-demo-audit
```

If the local branch already exists, switch to it and inspect its relationship to the remote before pulling. Review the diff against main, run the checks below, and test the real microphone/provider boundaries before merging. Do not apply the earlier ZIP patch to this branch; it would duplicate these changes.

Read `docs/full-demo-audit.md` for the evidence, known limitations and verification results. This is a synthetic demo audit, not clinical validation or approval for real-patient use.

## Changes that need deliberate review

1. **Queue API authorization:** admin and desk can call the next token, matching their queue screen. This is the only intentional widening of a backend role guard. Clinical editing, alert acknowledgment, document review and claim sign-off retain their existing roles.
2. **Role-aware UI:** admin clinical views are read-only; only desk workers can edit claim documents; patient-only conversations/teach-back are hidden for staff observers. Doctors review scheme information without submitting patient scheme answers. Package selection, permitted administrative tools and operational handoffs remain available under their existing server permissions.
3. **Prescription and BP parsing:** explicit numeric daily frequencies and a colon separator are accepted; BP accepts `x`/`×` between exactly two readings. Original words are kept. Ambiguity, range checks and clinician confirmation remain required. This does not add support for arbitrary free-form medical dictation.
4. **Voice lifecycle:** stopping speech also cancels pending audio; one early recognizer termination gets a bounded retry; server recognition failure falls back to browser speech with a temporary cooldown. Preparing/listening are distinguished, and late microphone streams are stopped after unmount. Device-level testing remains essential.
5. **Assistant trust and recovery:** supported commands/status resolve deterministically from authenticated context; AI actions cannot choose a different case or invent a source reading. Failed requests clear earlier action cards, and action retries retain their idempotency IDs.
6. **Care-plan and task recovery:** retries resume matching partial saves; task recipients resolve after delayed loading and no longer stay silently attached after editing. Patient instructions/answers disappear when their current source cannot be verified or the published plan changes.
7. **Small recovery fixes:** audit filters include the full selected local day; content/settings load failures have retry controls; staff-assisted registration cannot turn the staff session into a patient visit.

## Alternative: apply the earlier patch snapshot safely

Use a clean checkout. Keep the original clone and any teammate changes intact.

```powershell
git status --short
git switch -c review/full-demo-audit ca3a36b8fc725e2b1eadd6c6513af78630530b59
git apply --check C:\path\to\pakka-full-demo-audit.patch
git apply C:\path\to\pakka-full-demo-audit.patch
git diff --check
git status --short
```

If the destination already has this audit's edits, do not apply them twice. If current main has advanced, review the patch against those changes on a separate branch; stop on conflicts rather than forcing an overwrite. Do not copy databases, browser sessions, `.env` files or `node_modules` between machines. The bundle excludes those files.

## Reproduce verification

Use the Node version required by `product/package.json`, then:

```powershell
npm test
Set-Location product
npm ci
npm test -- --maxWorkers=1
npm run typecheck -- --incremental false
npm run build
$env:CI='true'
$env:PW_PORT='3271'
$env:ANTHROPIC_API_KEY=''
$env:GROQ_API_KEY=''
$env:SARVAM_API_KEY=''
npm run test:e2e
```

Chrome must be installed for the configured browser channel. Browser tests create isolated synthetic staff accounts and visits in `product/data/e2e`; do not point them at a real database. The production build must precede the browser run when `CI=true`.

From the repository root, verify the submission startup separately:

```powershell
docker compose -p pakka-review up --build -d
```

Open `http://localhost:3000`. Use only the documented synthetic demo accounts. A distinct Compose project name gives the review its own data volume. Stop that project afterward with `docker compose -p pakka-review down`; do not delete an existing data volume as part of review.

## Manual checks still required before merge

- On the recording device, test the first registration answer and several successive assistant turns without a second Speak tap. Repeat after a page reload and after a spoken reply. Check both successful permission grant and denied permission.
- With authorized provider configuration, test actual speech, mixed-language input and latency. If a provider is unavailable, verify the visible browser/typing fallback.
- Review queue permissions and read-only role behavior with the teammate. Confirm that the admin is not expected to impersonate a clinician.
- Confirm the exact prescription, BP source words, task recipient, patient registration receipt and claim PDF remain correct.
- The fixes are committed on an isolated review branch. Only after review should someone merge and deploy. No production validation is claimed for these edits.

## Reversibility

The original baseline commit is unchanged. Review on a separate branch/checkout and keep this patch as the record. On a clean review tree containing only this patch, `git apply -R --check` followed by `git apply -R` can reverse it. Do not run that against a tree containing later work without reviewing the diff first.
