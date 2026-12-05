# Pakka — Round 2 pitch deck content

## Slide 1 — Pakka

**A hospital visit patients can speak through, and clinicians can verify.**

Voice registration → nurse and doctor record → confirmed care plan → spoken patient guidance.

Scaler × Wispr Flow | Healthcare access | Synthetic prototype

## Slide 2 — The problem is the handoff

A patient arrives with a complaint in their own words. The desk asks questions; the nurse takes readings; the doctor gives instructions; the patient must remember them on the way to the lab, pharmacy and home.

At each handoff, a missed number, an unclear phrase or a language gap can change what the next person understands. We plan to test this workflow with a hospital; its prevalence and impact have not been measured.

## Slide 3 — Why voice comes first

Patients can answer one question aloud in English, Hindi or Tamil instead of filling a long form. Nurses can say readings while working. Doctors can dictate between patients with Wispr Flow. Patients can hear the confirmed plan and ask “Where now?”

Speech is the shortest path from the person who knows an answer to the person who needs it. The words stay visible for review, and typing remains available when speech fails.

India already has [QR-based Scan and Register](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2295972&lang=1&reg=48). Pakka carries the spoken record beyond check-in, through clinical confirmation and the patient's next steps.

## Slide 4 — One connected visit

1. **Patient speaks:** registration asks one question at a time, shows the captured words and reads them back.
2. **Nurse records:** spoken vitals become checked readings; an urgent reading creates a nurse alert.
3. **Doctor confirms:** dictated notes become proposed medicines, tests and follow-up items. Every clinical number and medicine detail needs confirmation before publishing.
4. **Patient hears:** the current plan, directions and questions stay linked to the confirmed record. A correction makes old output stale.

## Slide 5 — Who uses it, and how large is the setting?

**First users:** one hospital’s registration desk, nurses, doctors, administrator and patients using a kiosk or their own phone. The patient benefit is clearer next steps; the staff benefit is less repeated questioning and a source-linked record.

**Potential setting, not claimed adoption:** India’s National Health Mission listed **759 district hospitals and 970 other district-level facilities** as of 30 June 2024. We would begin with **one partner hospital**, then evaluate expansion by department and site. We have no hospital customers or measured patient reach yet.

Source: [National Health Mission infrastructure figures](https://nhm.gov.in/nhm_live/index1.php?lang=1&level=2&lid=190&sublinkid=1220).

## Slide 6 — What the prototype actually does

The working app has voice or typed registration, consent, patient accounts, staff roles, live queues, nurse alerts, doctor dictation and dose checks, a published patient care plan, teach-back differences, step-by-step guidance, hospital questions, and an admin content editor.

It starts with **no secret keys** using rule-based extraction and available browser speech. The screens and stored visits work together; this is more than a clickable mockup. All example people and hospital details are fictional.

## Slide 7 — The moment that matters

In a fictional demonstration, the doctor dictates: “Paracetamol 500 milligrams twice daily after food for five days.” Pakka proposes the care-plan item and highlights the medicine, number, frequency, food timing and duration in the original words.

The doctor checks and confirms each item. Only then can the patient listen. If the doctor changes a detail, the old spoken plan and dependent answers become stale until republished. Pakka does not prescribe or decide what treatment is correct.

## Slide 8 — Safety is part of the workflow

- Unsaid facts stay blank; AI output is only a proposal tied to source words.
- Clinical items require the doctor’s explicit confirmation before patient playback.
- A misheard number can be corrected before publication; corrections invalidate dependent output.
- Hindi and Tamil patient-facing packs are **drafts awaiting fluent review**. Clinical playback remains in reviewed English until a pack is approved.
- Scheme guidance says the desk will check; synthetic claim rules are illustrative and never presented as official approval.

## Slide 9 — What it depends on, and what if it fails

**Core:** Next.js, TypeScript and SQLite run locally or in Docker. No paid provider or API key is required to open and use the synthetic app.

**Optional voice:** Sarvam handles Indian-language speech; where available, browser speech is the fallback. If neither works, patients and staff type, with the same review step.

**Optional AI:** Claude or Groq proposes multi-field extraction and non-clinical translations. If unavailable or costly, the rule-based path asks one question at a time. Wispr Flow is a separate dictation tool, not an embedded API. We will measure provider cost per completed visit before choosing a production plan.

## Slide 10 — How we would know it helps

**Proposed pilot, not achieved results:** after hospital and language approvals, compare roughly **50 usual visits with 50 Pakka-assisted visits** in the same department.

Measure time to complete registration, staff corrections per visit, time from doctor instruction to confirmed patient plan, repeat-back differences caught, and provider cost per visit. Safety gates: **zero unconfirmed clinical numbers played**, **zero stale plans played**, and **zero unreviewed clinical translations played**. Record every failure and fall back to staff review.

## Slide 11 — Launch path

1. **Co-design:** recruit one hospital operations sponsor and have a desk worker, nurse, doctor and language reviewers walk through the synthetic flows.
2. **Pilot readiness:** replace fictional rooms and answers with hospital-approved content; review consent, language packs, security, backups and local workflow.
3. **Limited trial:** begin in one outpatient department under hospital approval; compare the measured workflow with usual care and revise the product.
4. **Grow:** add departments and hospitals through versioned content packs. Seek official integration only with the relevant authority’s permission.

## Slide 12 — What is real today, and what comes next

**Working software:** connected roles and visits, keyless Docker startup, source-linked confirmation, care-plan playback, alerts, guide, audit and tests.

**Simulated:** patients, hospital, rooms, schemes, claim rules and phone calls. Hindi and Tamil clinical text is awaiting human review.

**Not built or claimed:** a live telephone/SMS line, official PM-JAY or ABHA connection, real-patient deployment, clinical outcome improvement or hospital adoption.

Pakka extends our Round 1 claim-preparation idea upstream: get the right answer into the visit record before it becomes a missing claim detail. **We are seeking one hospital partner to test that hypothesis responsibly.**
