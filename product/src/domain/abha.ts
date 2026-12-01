// ABHA (Ayushman Bharat Health Account) — SIMULATED. Pakka models how a hospital would join India's health exchange
// (ABDM): a patient's 14-digit ABHA number links their visits, and another hospital's records are seen only after the
// patient approves a consent request, for a purpose and a limited time. Nothing here talks to the real ABDM.
//
// Aadhaar is used only to create an ABHA: the number is checked (Verhoeff checksum, as UIDAI uses) and then dropped.
// It is never stored, logged or returned. Pure functions.

/** Verhoeff checksum tables (Aadhaar's last digit is a Verhoeff check digit). */
const D = [[0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [1, 2, 3, 4, 0, 6, 7, 8, 9, 5], [2, 3, 4, 0, 1, 7, 8, 9, 5, 6], [3, 4, 0, 1, 2, 8, 9, 5, 6, 7], [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
  [5, 9, 8, 7, 6, 0, 4, 3, 2, 1], [6, 5, 9, 8, 7, 1, 0, 4, 3, 2], [7, 6, 5, 9, 8, 2, 1, 0, 4, 3], [8, 7, 6, 5, 9, 3, 2, 1, 0, 4], [9, 8, 7, 6, 5, 4, 3, 2, 1, 0]];
const P = [[0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [1, 5, 7, 6, 2, 8, 3, 0, 9, 4], [5, 8, 0, 3, 7, 9, 6, 1, 4, 2], [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
  [9, 4, 5, 3, 1, 2, 6, 8, 7, 0], [4, 2, 8, 6, 5, 7, 3, 9, 0, 1], [2, 7, 9, 3, 8, 0, 6, 4, 1, 5], [7, 0, 4, 6, 9, 1, 3, 2, 5, 8]];

export function verhoeffValid(digits: string): boolean {
  if (!/^\d+$/.test(digits)) return false;
  let check = 0;
  [...digits].reverse().forEach((digit, index) => { check = D[check][P[index % 8][Number(digit)]]; });
  return check === 0;
}

/** A 12-digit Aadhaar number that passes the checksum (and does not start with 0 or 1). Spaces and dashes are ignored. */
export function aadhaarValid(value: string): boolean {
  const digits = value.replace(/[\s-]/g, '');
  return /^[2-9]\d{11}$/.test(digits) && verhoeffValid(digits);
}

/** "12-3456-7890-1234": an ABHA number as written. Spaces, dashes or none are accepted; null when not 14 digits. */
export function normalizeAbha(value: string): string | null {
  const digits = value.replace(/[\s-]/g, '');
  if (!/^\d{14}$/.test(digits)) return null;
  return `${digits.slice(0, 2)}-${digits.slice(2, 6)}-${digits.slice(6, 10)}-${digits.slice(10)}`;
}

/** "XX-XXXX-XXXX-1234": what screens show, so the full number is not read over a shoulder. */
export const maskAbha = (abha: string) => `XX-XXXX-XXXX-${abha.slice(-4)}`;

export type RecordType = 'visits' | 'prescriptions' | 'lab_reports' | 'allergies';
export const RECORD_TYPES: RecordType[] = ['visits', 'prescriptions', 'lab_reports', 'allergies'];
export const RECORD_LABEL: Record<RecordType, string> = { visits: 'Past visits', prescriptions: 'Prescriptions', lab_reports: 'Lab reports', allergies: 'Allergies' };

/** How long a doctor may see the records once the patient says yes. */
export const CONSENT_HOURS = [1, 24, 72] as const;
export type ConsentHours = typeof CONSENT_HOURS[number];

export type ConsentStatus = 'requested' | 'granted' | 'denied' | 'revoked' | 'expired';

/** A request's status at a moment: a granted one past its end is expired; an unanswered one lapses after 24 hours. */
export function consentStatusAt(consent: { status: ConsentStatus; requestedAt: string; expiresAt: string | null }, now = new Date()): ConsentStatus {
  if (consent.status === 'granted' && consent.expiresAt && Date.parse(consent.expiresAt) <= now.getTime()) return 'expired';
  if (consent.status === 'requested' && now.getTime() - Date.parse(consent.requestedAt) > 24 * 3600_000) return 'expired';
  return consent.status;
}

/** What the patient is asked, in their language. */
export function consentQuestion(language: string, who: string, hours: number, types: RecordType[]): string {
  const what = types.map(type => ({ en: RECORD_LABEL[type].toLowerCase(), hi: ({ visits: 'पिछली मुलाक़ातें', prescriptions: 'पर्चे', lab_reports: 'जाँच रिपोर्ट', allergies: 'एलर्जी' })[type],
    ta: ({ visits: 'முந்தைய வருகைகள்', prescriptions: 'மருந்துச் சீட்டுகள்', lab_reports: 'பரிசோதனை அறிக்கைகள்', allergies: 'ஒவ்வாமைகள்' })[type] }));
  const list = (code: 'en' | 'hi' | 'ta') => what.map(item => item[code]).join(', ');
  if (language === 'hi') return `${who} आपके दूसरे अस्पतालों के रिकॉर्ड (${list('hi')}) ${hours} घंटे के लिए देखना चाहते हैं। क्या आप अनुमति देते हैं? हाँ या नहीं कहिए।`;
  if (language === 'ta') return `${who} உங்கள் மற்ற மருத்துவமனைப் பதிவுகளை (${list('ta')}) ${hours} மணி நேரம் பார்க்க விரும்புகிறார். அனுமதிக்கிறீர்களா? ஆம் அல்லது இல்லை என்று சொல்லுங்கள்.`;
  return `${who} would like to see your records from other hospitals (${list('en')}) for ${hours} hour${hours === 1 ? '' : 's'}. Do you allow this? Say yes or no.`;
}
