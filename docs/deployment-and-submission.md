# Deployment and submission handoff

Prepared 30 November 2026. Use synthetic data only for the public judge demo.

## Live judge demo

- URL: https://pakka-demo.onrender.com
- Render service: pakka-demo, Free Docker instance (`srv-dc6i4mlg1s2s73cldt70`).
- Blueprint: pakka-hackathon, branch `codex/submission-readiness`.
- Verified deployed code: `47cb992` on 30 November 2026.
- Live checks: public home screen opened; `demo.doctor` signed in and saw both synthetic sample visits; logged out afterward.
- Staff IDs: `demo.doctor`, `demo.nurse`, `demo.desk`, `demo.admin`.
- The generated password is in Render's Environment settings under `PAKKA_DEMO_PASSWORD`; never put it in Git or public page text.
- This deployment uses no AI or speech API keys. Browser speech availability depends on the device.
- Render Free can sleep and discard local data. This is shared demo state until the instance restarts, not one clean copy per judge.

Render dashboard: https://dashboard.render.com/web/srv-dc6i4mlg1s2s73cldt70

## Current position

The current app is integrated on main, including the phone simulator, claim tracker, schemes, translated patient labels,
accessibility checks and README. Source commit b263230 passed the GitHub app and Docker jobs. That demonstrates a working
tested prototype; it does not demonstrate clinical validation or hospital approval.

## Recommended free deployment: Render, with disposable demo data

Render Free runs the existing Docker app and supplies HTTPS. Its free service sleeps after 15 minutes without inbound
traffic. Waking takes about a minute. Local files are lost on sleep, redeploy or restart; no persistent disk is available
on the free plan. Therefore this configuration deliberately recreates fictional demo accounts and two sample OPD visits
after a fresh boot. Judges' edits and sessions can disappear. This is not a persistent hospital deployment.

Official source: https://render.com/docs/free

1. After this branch is reviewed and merged, connect MysteryMindz/pakka in Render and create a Blueprint using render.yaml.
2. Confirm the plan explicitly says Free. The Blueprint generates PAKKA_DEMO_PASSWORD; find its value in the service's
   Environment settings. Keep it out of Git and recorded video. Sign in using demo.doctor, demo.nurse, demo.desk or demo.admin.
3. Wait for the log line `Prepared 2 synthetic visits` or the already-exists message. The server listens on Render's PORT.
4. Open the HTTPS link in a private browser. Test registration, doctor and patient screens, speech permissions, and refresh.
5. Set PAKKA_PUBLIC_URL to that HTTPS URL for the QR poster. Put optional AI/speech keys in the environment only.
6. Share only the necessary synthetic role credentials privately with judges. A shared demo admin can alter synthetic
   content/accounts, so do not mix this database, password or environment with any hospital system.
7. Record the demo against this actual deployment. Keep the repo and links available through the organizers' testing period.

The default Docker Compose command still starts without API keys or a .env file. Demo bootstrap is disabled by default.
For a hosted demo the password is an account password, not an AI provider key.

## Local rehearsal

From product/ after npm ci and npm run build:

```powershell
$env:PAKKA_DATA_MODE = 'synthetic'
$env:PAKKA_DB_PATH = "$PWD/data/judge-rehearsal.db"
$env:PAKKA_DEMO_SEED = '1'
# Set PAKKA_DEMO_PASSWORD securely in this terminal; at least 14 characters.
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/start-hosted.mjs
```

Sample visits are seeded only when there are no existing registrations and the database has not completed bootstrap.
Existing registrations prevent seeding even after the calendar day changes or a marker file is lost. Re-running does not
overwrite staff passwords or remove existing visits. Use a new dedicated database for a clean rehearsal. Existing reset buttons handle synthetic
registration and inpatient scenarios through authenticated, audited APIs. No unauthenticated public reset was added.

## Better persistence options

- Oracle Always Free VM with a Docker volume fits the current SQLite design and persists the database. Account/card
  verification, available regional capacity, HTTPS configuration and server maintenance are required. Free capacity is not
  guaranteed. https://www.oracle.com/cloud/free/faq/
- Koyeb Free does not support persistent volumes and has limited compute, so it does not solve the database issue.
  https://www.koyeb.com/docs/reference/instances
- Vercel Functions are not a drop-in host for this local writable SQLite application. An external database/storage adapter
  would be a separate engineering change. https://vercel.com/docs/functions/runtimes

Do not pick a platform based only on its ability to render the home page; test account and visit persistence too.

## Remaining submission work and effort estimate

Estimates for focused team effort, not promises or a real-patient release schedule:

| Item | Remaining effort |
| --- | --- |
| Account connection, deploy, actual HTTPS/device smoke test | 1–3 hours if the host accepts the build |
| Rehearse, record, subtitle and upload a <=3-minute video | 3–6 hours |
| Review the draft PDF, replace placeholders and final factual check | 1–2 hours |
| Final link/access checks and one-time form submission | 30–60 minutes |

Allow roughly one focused day, or two with recording/deployment problems. Keep further feature additions out of the
submission path unless a concrete test failure requires them.

## What remains beyond the prototype

Hospital-specific content and consent approval; fluent clinical language review; official scheme rules before real
claim handling; HTTPS, protected keys, persistence, monitoring, retention and tested off-server backups; hospital
data-protection and operational approval. Real phone/SMS, PM-JAY/ABHA integration and device vitals remain roadmap items.
Real-patient readiness cannot be estimated from code completion alone.
