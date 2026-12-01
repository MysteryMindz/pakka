// SIMULATED national health exchange. For a demo ABHA number it returns a fictional patient's records from fictional
// hospitals, made the same way every time from the number, so a demo is repeatable. Every record is labelled with its
// source and marked simulated. A real build replaces this file with the ABDM gateway (as a Health Information User),
// after the hospital is registered and certified in the ABDM sandbox.
import { createHash, randomInt } from 'node:crypto';
import type { RecordType } from '../domain/abha';

export interface ExternalRecord {
  source: string;
  date: string;
  type: RecordType;
  title: string;
  lines: string[];
}

const HOSPITALS = ['District Hospital, Madurai (fictional)', 'Primary Health Centre, Tambaram (fictional)', 'Government Medical College Hospital, Patna (fictional)', 'Community Health Centre, Salem (fictional)'];
const VISITS = [
  { title: 'Fever and body ache, 3 days', prescriptions: ['Paracetamol 500 mg, 1 tablet three times a day after food, 3 days'], labs: ['CBC: within reference range', 'Malaria rapid test: negative'] },
  { title: 'Cough with cold, 1 week', prescriptions: ['Cetirizine 10 mg, 1 tablet at night, 5 days', 'Steam inhalation twice a day'], labs: ['Chest X-ray: no abnormality reported'] },
  { title: 'High blood pressure follow-up', prescriptions: ['Amlodipine 5 mg, 1 tablet in the morning, 30 days'], labs: ['BP 148/92 mmHg at the visit', 'Serum creatinine: 0.9 mg/dL'] },
  { title: 'Sugar check (known diabetes)', prescriptions: ['Metformin 500 mg, 1 tablet twice a day after food, 30 days'], labs: ['Fasting blood sugar: 156 mg/dL', 'HbA1c: 7.4%'] },
  { title: 'Loose motions, 2 days', prescriptions: ['ORS after every loose stool', 'Zinc 20 mg, 1 tablet a day, 14 days'], labs: ['Stool routine: no ova or cysts seen'] },
];
const ALLERGIES = [['No known drug allergy recorded'], ['Penicillin: rash (recorded 2023)'], ['Sulfa drugs: itching (recorded 2022)'], ['No known drug allergy recorded']];

/** A small generator seeded by the ABHA number, so the same number always gives the same history. */
function seeded(abha: string) {
  let state = createHash('sha256').update(abha).digest().readUInt32BE(0) || 1;
  return (max: number) => { state = (state * 1103515245 + 12345) % 2147483648; return state % max; };
}

export function externalRecords(abha: string, types: RecordType[], now = new Date()): ExternalRecord[] {
  const next = seeded(abha);
  const count = 1 + next(3);
  const records: ExternalRecord[] = [];
  for (let index = 0; index < count; index += 1) {
    const visit = VISITS[next(VISITS.length)];
    const source = HOSPITALS[next(HOSPITALS.length)];
    const date = new Date(now.getTime() - (40 + index * 120 + next(60)) * 86_400_000).toISOString().slice(0, 10);
    if (types.includes('visits')) records.push({ source, date, type: 'visits', title: visit.title, lines: [`Seen in OPD at ${source.split(',')[0]}.`] });
    if (types.includes('prescriptions')) records.push({ source, date, type: 'prescriptions', title: `Prescription: ${visit.title.toLowerCase()}`, lines: visit.prescriptions });
    if (types.includes('lab_reports')) records.push({ source, date, type: 'lab_reports', title: 'Lab report', lines: visit.labs });
  }
  if (types.includes('allergies')) records.push({ source: 'Patient’s health locker (fictional)', date: now.toISOString().slice(0, 10), type: 'allergies', title: 'Allergies', lines: ALLERGIES[next(ALLERGIES.length)] });
  return records.sort((a, b) => b.date.localeCompare(a.date));
}

/** A new demo ABHA number and address, as if created through Aadhaar OTP. The Aadhaar number plays no part in it. */
export function newDemoAbha(name: string | null): { abha: string; address: string } {
  const digits = `91${Array.from({ length: 12 }, () => randomInt(10)).join('')}`;
  const abha = `${digits.slice(0, 2)}-${digits.slice(2, 6)}-${digits.slice(6, 10)}-${digits.slice(10)}`;
  const handle = (name ?? 'patient').toLowerCase().normalize('NFKD').replace(/[^a-z]/g, '').slice(0, 12) || 'patient';
  return { abha, address: `${handle}${digits.slice(-4)}@sbx` };
}

/** The demo OTP: there is no SMS, so the screen shows it. Real ABDM sends it to the Aadhaar-linked mobile. */
export const DEMO_OTP = '123456';
