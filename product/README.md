# Pakka product build

This directory is the staged Next.js/TypeScript product. It is the default app in the root Docker Compose setup. It has a keyless main screen, a synthetic inpatient case, a source-linked fact API, doctor review, English patient playback, patient repeat-back, Mitra document review, and a versioned claim-pack PDF. All displayed names and cases are synthetic.

## Baseline before migration

On 28 November 2026, `npm test` in the repository root passed 5/5 existing tests. The original app remains runnable through the Compose `legacy` profile on port 3002. The default Compose service now points to this product, but the container itself could not be tested in the current environment because Docker is unavailable.

## Local development

Use Node.js 24.15 or newer. Install the pinned dependencies with `npm ci`, then run `npm run dev`. Use `npm run build`, `npm run typecheck`, `npm test`, and `npm run test:e2e` to verify the current slice. No API key is needed for the main screen. The browser test uses installed Chrome.

Open `/case/SYN-IPD-001` for the shared record, `/doctor/SYN-IPD-001` to propose and confirm a synthetic implant-size fact or fictional medicine instruction, and `/patient/SYN-IPD-001` to hear a published instruction and repeat it back. The doctor box accepts text from Wispr Flow when installed, but Wispr was not exercised by the automated tests. Browser speech playback and recognition are capability checked. The browser test simulated recognition; it did not test real microphone accuracy, audible output, translation, or clinical safety. The phrase extractors accept only narrow English demo grammar and do not validate real clinical text.

The patient repeat-back comparison flags missing or different medicine details for clinician review. Repeating the expected words does not establish that a person understood them. An instruction correction makes prior playback and repeat-back stale.

The Ayushman desk at `/desk/SYN-IPD-001` compares a doctor-confirmed stent size with an uploaded PNG/JPEG/PDF label. Uploads store real bytes in the local SQLite database; they start unreviewed, and the demo Mitra must inspect the file and enter the size printed on it. A mismatch remains blocked until the doctor confirms a correction. Removing or replacing the file removes its review. The checklist is explicitly illustrative, **not an official PM-JAY rule**; the reviewer name is a demo label, not authenticated identity, and the app cannot verify that the typed size truly appears on the file.

After both checks are ready, the demo doctor can type a name and registration number to acknowledge the current record version. The Mitra can then download a one-page PDF with the source words, checklist version, file hash, review details, and synthetic status. Any relevant edit makes the acknowledgment stale and blocks a new export. Previously downloaded PDFs cannot be revoked; each states its generation revision. The current PDF font supports English/Roman-script content only and refuses unsupported scripts instead of losing exact source words. The footer describes automated checks and a synthetic acknowledgment; no AI model or authenticated clinical verification is active yet.

The [core runbook](docs/core-runbook.md) provides the complete synthetic demo steps and reset command. The implementation design is [here](../docs/superpowers/specs/2026-11-28-pakka-system-design.md), and the core task plan is [here](../docs/superpowers/plans/2026-11-28-pakka-core.md).
