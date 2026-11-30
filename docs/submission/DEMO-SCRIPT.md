# Pakka Round 2: three-minute demo script

**Target runtime:** 2:50–2:55. Record the real app running from the public repository in synthetic mode. Use screen recording with system audio, voice narration and readable captions. Show actual interactions; trim waiting time only. The video is a product demonstration, not evidence of clinical outcomes or hospital deployment.

## Before recording

1. Start the keyless app and create fictional staff accounts using the documented setup. Have a doctor and an Ayushman desk tab signed in. Keep their passwords out of the recording.
2. Rehearse one fictional OPD registration. Choose a language you can speak clearly. Browser recognition varies; if it fails, show the transcript correction or typing fallback honestly. Use Wispr Flow for the doctor's dictated notes only if it is actually running.
3. Prepare the separate synthetic inpatient case `SYN-IPD-001` for the claims-desk shot. Use a fictional stent-label file. Never show real patient data, claim references or a government portal.
4. Set browser zoom so the text, transcript, dose guard and claim statuses are legible at 1080p. Confirm audio capture and keep the final export under three minutes.

## Shot list and narration

| Time | Screen and action | Say this | On-screen caption |
| --- | --- | --- | --- |
| 0:00–0:12 | Open Pakka's home page, then the registration screen. | “At a busy hospital, the answer may be spoken but the record still has to be correct. Pakka carries a patient's words through registration and a doctor's confirmed care plan.” | **Synthetic demo. Fictional patients and hospital.** |
| 0:12–0:42 | Choose Hindi or Tamil. Tap the mic and speak one registration answer. Show the recognised words in the box, check them, then press Send. Cut through the remaining questions; show the read-back before confirming. | “The patient speaks one answer at a time in their language. Pakka shows exactly what it heard before saving it. The patient can correct a word, and the form keeps the answer's source.” | **Voice → visible transcript → patient review.** Draft translations are labelled. |
| 0:42–0:58 | Confirm the read-back and show the token and patient sign-in slip. Do not linger on the temporary password. | “A confirmed registration creates a token and a private patient sign-in. The hospital's queue can see the new visit.” | **Token issued only after read-back.** |
| 0:58–1:43 | In the doctor's tab, open that visit. Dictate with Wispr Flow: “Tab Paracetamol 500 mg one tablet three times a day after food for 5 days. CBC today.” Click Structure notes. Show the source sentence, highlighted drug and numbers, then tick the guard, confirm and publish. | “The doctor dictates normally. Pakka proposes a medicine and a test, but highlights the drug, dose, frequency and duration for checking. The doctor confirms every item before publishing. An unconfirmed proposal cannot reach the patient.” | **AI or rules propose; clinician confirms.** Exact source words remain visible. |
| 1:43–2:18 | Sign in as the fictional patient; show medicine card and Listen. If a Hindi or Tamil clinical pack is still a draft, show its review notice and English clinical playback. Enter a repeat-back with the wrong frequency; show the result on the doctor screen. | “The patient sees only the published plan and can listen to it. When the patient repeats a different frequency, Pakka flags the difference for the doctor to review. It does not declare that the patient understood.” | **Clinical playback stays in a reviewed language.** “Difference for doctor review” is not a diagnosis. |
| 2:18–2:43 | Switch to the **separate** synthetic inpatient case at `/desk/SYN-IPD-001`. Show a missing stent-label item red; show the spoken question to the doctor. Attach and review a fictional label only if that action can be completed clearly on camera; otherwise leave it red. | “For a separate inpatient claim, the desk sees exactly which evidence is missing. A spoken answer may complete the doctor's note, but it cannot stand in for the actual stent label. The hospital still files on its existing portal.” | **Separate synthetic claim case. No government submission or approval.** |
| 2:43–2:55 | Return to the home page or a simple title card with the repository link. | “Pakka's voice flow is already runnable without secret keys. The next step is testing it with hospitals and reviewing patient-facing language packs with fluent speakers.” | **Working prototype · keyless startup · public GitHub code.** |

## Recording checks

- The spoken answer and its on-screen transcript must both be visible. Do not let a misheard word silently pass as correct.
- Show at least one actual voice input and one actual spoken output. If the device has no suitable speech voice, show the text-only fallback and narrate that limitation.
- Keep Hindi and Tamil clinical playback described as **awaiting human review** until a fluent reviewer approves those packs. Registration and non-clinical draft translations may be demonstrated with their draft badge.
- The desk shot is a **different synthetic inpatient visit** from the OPD patient journey. Add the caption so the edit does not imply they are one record.
- Do not claim real calls, SMS, portal submission, official claim-rule validation, measured time savings or patient outcomes. The phone feature is a browser simulator.
- Put the repository URL in the YouTube description and verify the uploaded video is public or unlisted and playable before submitting.
