'use client';

// Patient-facing text: the chosen language's pack, with these English fallbacks until every pack has the key
// (requested from the backend). Also keeps <html lang> in step with the chosen language for screen readers.
import { useEffect } from 'react';
import { fill } from './api';
import { useLanguage } from './use-language';

export const patientText: Record<string, string> = {
  tokenWaitingTitle: 'Waiting for staff to call your token', tokenCalledTitle: 'Your token has been called',
  tokenExpiredTitle: 'This token was for an earlier day', tokenAhead: '{count} waiting ahead of you.',
  tokenEstimate: 'Estimated wait: about {minutes} minutes', tokenEstimateNote: 'An estimate only ({basis}). Staff may call tokens in a different order.',
  tokenNoDoctor: 'No doctor is on duty in this department right now, so there is no wait estimate. Please ask at the help desk.',
  tokenGoNow: 'Please go to {room} now.', tokenExpiredNote: 'Ask registration staff for a current token. Do not use this old queue position.',
  tokenWhereToGo: 'Where to go', tokenUnavailable: 'Live token status unavailable. Ask registration staff.',
  tokenReviewTitle: 'Staff will confirm your department',
  tokenReviewText: 'This department is a suggestion from your words. Registration staff confirm the right department and room.',
  tokenMyCarePlan: 'My care plan', tokenMyToken: 'My token and queue',
  navMyVisit: 'My visit', navChangePassword: 'Change password', navLogOut: 'Log out', checkingSignIn: 'Checking your sign-in…',
  noAccess: 'You don’t have access to this page.', goToYourPage: 'Go to your page', rolePatient: 'Patient',
  loginTitle: 'Sign in', loginId: 'Your ID', loginPassword: 'Password', loginShow: 'Show', loginHide: 'Hide', loginButton: 'Sign in',
  loginSigningIn: 'Signing in…',
  loginPatientHint: 'Patients: use the ID and password from your registration slip. You can change the password after signing in.',
  loginWrong: 'That ID and password do not match. Please check and try again.',
  loginLocked: 'Too many attempts. Try again in about {minutes} minutes, or ask the registration desk.',
  loginNote: 'Patients get their ID and password when they register. If you forgot yours, ask the registration desk.',
  pwTitle: 'Change password', pwTemporary: 'You are using a temporary password. You can choose your own now or later.',
  pwReminder: 'You are using a temporary password.', pwReminderLater: 'Not now',
  pwCurrent: 'Current password', pwNew: 'New password (at least {minimum} characters)', pwRepeat: 'New password again',
  pwSubmit: 'Change password', pwTooShort: 'Use at least {minimum} characters.', pwDifferent: 'The two new passwords are different.',
  pwSame: 'Choose a password different from the current one.', pwWrongCurrent: 'The current password is wrong.',
  myVisitsTitle: 'My visits', myVisitsNone: 'No visits yet. Register at the hospital kiosk or desk.', myVisitsLatest: 'Latest',
  myVisitsToken: 'Token {token}', myVisitsChangePw: 'Change your password if you are still using the one from your registration slip.',
  patientNote: 'Only what your doctor has confirmed is shown here. If you feel worse, speak to a nurse or doctor straight away.',
  repeatSaved: 'Your words were saved for your doctor to check with you.',
  guideFictional: 'These rooms are the fictional sample hospital.',
  schemeFictional: 'These schemes are the fictional sample list, not real scheme rules.',
  schemeNotThisVisit: 'Not for this visit', schemeChange: 'Change my answers',
  registerTitle: 'Register by voice',
  registerNote: 'Speak or type in your language. Every answer is shown for review before your token is issued. Typing always works.',
  askPageTitle: 'Ask the hospital',
  askPageNote: 'Answers come only from the hospital’s published information. No medical advice. For anything else, ask the help desk.',
};

/** Text for one key in the chosen language (pack first, then the English fallback above). */
export function textFrom(ui: Record<string, string> | undefined, key: string, values: Record<string, string | number> = {}): string {
  return fill(ui?.[key] ?? patientText[key] ?? key, values);
}

/** The chosen language's text, plus <html lang> kept in step with it. */
export function usePatientText() {
  const language = useLanguage();
  useEffect(() => {
    if (language.info?.bcp47) document.documentElement.lang = language.info.bcp47;
  }, [language.info?.bcp47]);
  const t = (key: string, values: Record<string, string | number> = {}) => textFrom(language.pack?.ui, key, values);
  return { ...language, t };
}
