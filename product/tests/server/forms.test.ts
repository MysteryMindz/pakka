import { randomBytes, randomUUID } from 'node:crypto';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formTemplate, type FormAnswer } from '../../src/domain/forms';
import { createEncounter } from '../../src/domain/model';
import type { SessionUser } from '../../src/server/auth-store';
import { Erasure } from '../../src/server/erasure';
import { formView, markReviewed, recordConsent, saveSection, witnessConsent } from '../../src/server/form-service';
import { FormStore } from '../../src/server/form-store';
import { RegistrationService } from '../../src/server/registration-service';
import { VisitService } from '../../src/server/visit-service';

type Global = Record<string, unknown>;
const VISIT = 'SYN-IPD-002';
const template = formTemplate('admission')!;
const nurse: SessionUser = { kind: 'staff', id: 'u-nurse', username: 'nurse.ravi', name: 'Nurse Ravi', role: 'nurse', mustChangePassword: false };
const patient: SessionUser = { kind: 'patient', id: 'u-patient', username: 'P-1234567', name: 'Sunita Rao', role: 'patient', mustChangePassword: false } as SessionUser;

let path: string;
let forms: FormStore;
let registration: RegistrationService;
let visits: VisitService;

beforeEach(() => {
  vi.stubEnv('PAKKA_DATA_MODE', '');
  path = join(tmpdir(), `pakka-forms-${randomUUID()}.db`);
  forms = new FormStore(path);
  registration = new RegistrationService(path);
  visits = new VisitService(path);
  visits.create(createEncounter(VISIT, 'inpatient'));
  Object.assign(globalThis as Global, { pakkaFormStore: forms, pakkaRegistrationService: registration, pakkaDemoService: visits });
});
afterEach(() => {
  vi.unstubAllEnvs();
  for (const key of ['pakkaFormStore', 'pakkaRegistrationService', 'pakkaDemoService']) delete (globalThis as Global)[key];
  forms.close(); registration.close(); visits.close();
  rmSync(path, { force: true });
});

const spoken = (value: string | null, exactText: string, extra: Partial<FormAnswer> = {}): FormAnswer =>
  ({ status: value === null ? 'not_known' : 'answered', value, exactText, sourceWords: exactText, context: null, language: 'en', source: 'voice', ...extra });

const sections: Record<string, Record<string, FormAnswer>> = {
  about: { name: spoken('Sunita Rao', 'My name is Sunita Rao'), age: spoken('58', '58 years'), sex: spoken('female', 'female'), mobile: spoken('9840011223', '98400 11223') },
  contact: { kin_name: spoken('Arjun', 'My son Arjun. His number is 98410 23456.'), kin_relationship: spoken('son', 'My son Arjun. His number is 98410 23456.'),
    kin_phone: spoken('9841023456', 'My son Arjun. His number is 98410 23456.') },
  health: { medicines: spoken('Metformin', 'I take metformin for sugar.'),
    allergies: spoken('Penicillin', 'Yes', { context: 'I think I am allergic to penicillin or something like that.' }) },
  scheme: { ayushman_card: spoken('yes', 'Yes, I have one') },
};

function fillAll(user: SessionUser = nurse) {
  let revision = 0;
  for (const id of ['about', 'contact', 'health', 'scheme']) revision = saveSection(template, VISIT, user, id, sections[id], revision).revision;
  return revision;
}

describe('saving a form', () => {
  it('keeps every version, refuses a save from a stale screen, and seals answers at rest', () => {
    vi.stubEnv('PAKKA_DATA_KEY', randomBytes(32).toString('base64'));
    const first = saveSection(template, VISIT, nurse, 'contact', sections.contact, 0);
    expect(first.revision).toBe(1);
    expect(() => saveSection(template, VISIT, nurse, 'health', sections.health, 0)).toThrow(/changed on another screen/);
    saveSection(template, VISIT, nurse, 'health', sections.health, 1);
    const view = formView(template, VISIT);
    expect(view.status).toBe('in_progress');
    expect(view.record?.confirmedSections).toEqual(['contact', 'health']);
    expect(view.history.map(item => item.revision)).toEqual([2, 1]);
    const db = new DatabaseSync(path);
    const raw = (db.prepare('SELECT body FROM form_records ORDER BY id DESC LIMIT 1').get() as { body: string }).body;
    db.close();
    expect(raw).not.toContain('Arjun');
    expect(raw).not.toContain('Penicillin');
  });

  it('refuses an answer the words do not back, a missing answer, and an unknown field', () => {
    expect(() => saveSection(template, VISIT, nurse, 'contact', { ...sections.contact, kin_phone: spoken('9999999999', 'His number is 98410 23456') }, 0))
      .toThrow(/does not match the words/);
    expect(() => saveSection(template, VISIT, nurse, 'health', { ...sections.health, allergies: spoken('Aspirin', 'Yes', { context: 'I think penicillin, maybe' }) }, 0))
      .toThrow(/does not match the words/);
    const { kin_phone: _dropped, ...partial } = sections.contact;
    expect(() => saveSection(template, VISIT, nurse, 'contact', partial, 0)).toThrow(/needs an answer/);
    expect(() => saveSection(template, VISIT, nurse, 'contact', { ...sections.contact, aadhaar: spoken('1234', '1234') }, 0)).toThrow(/not part of this section/);
    expect(() => saveSection(template, VISIT, nurse, 'contact', { ...sections.contact, kin_phone: spoken(null, "I don't know") }, 0)).toThrow(/needs an answer/);
    expect(formView(template, VISIT).record).toBeNull();
  });

  it('accepts "not known" where allowed, and asks for the read-back again after an answer changes', () => {
    let revision = fillAll();
    revision = markReviewed(template, VISIT, nurse, revision).revision;
    expect(formView(template, VISIT).status).toBe('awaiting_consent');
    const changed = saveSection(template, VISIT, nurse, 'health', { ...sections.health, allergies: spoken(null, "I don't know") }, revision);
    expect(changed.reviewedAt).toBeNull();
    expect(changed.answers.allergies).toMatchObject({ status: 'not_known', value: null });
  });
});

describe('spoken consent', () => {
  it('needs the read-back first, a clear answer, and only staff can witness', () => {
    let revision = fillAll(patient);
    const consent = { words: 'हाँ, मैं सहमत हूँ।', language: 'hi', consenter: 'patient' };
    expect(() => recordConsent(template, VISIT, patient, consent, null, revision)).toThrow(/Read back/);
    revision = markReviewed(template, VISIT, patient, revision).revision;
    expect(() => recordConsent(template, VISIT, patient, { ...consent, words: 'क्या मतलब?' }, null, revision)).toThrow(/not a clear yes or no/);
    expect(() => recordConsent(template, VISIT, patient, { ...consent, witnessed: true }, null, revision)).toThrow(/Only hospital staff/);
    const saved = recordConsent(template, VISIT, patient, consent, 'Yes, I agree.', revision);
    expect(saved.consent).toMatchObject({ decision: 'agreed', words: 'हाँ, मैं सहमत हूँ।', language: 'hi', machineTranslation: 'Yes, I agree.', witness: null });
    expect(formView(template, VISIT).status).toBe('awaiting_witness');
    expect(() => witnessConsent(template, VISIT, patient, saved.revision)).toThrow(/Only a nurse, doctor or desk/);
    const witnessed = witnessConsent(template, VISIT, nurse, saved.revision);
    expect(witnessed.consent?.witness).toMatchObject({ id: nurse.id, name: 'Nurse Ravi', role: 'nurse' });
    expect(formView(template, VISIT).status).toBe('complete');
    expect(() => witnessConsent(template, VISIT, nurse, witnessed.revision)).toThrow(/already has a witness/);
  });

  it('records a relative consenting for the patient, with a staff witness at once', () => {
    const revision = markReviewed(template, VISIT, nurse, fillAll()).revision;
    expect(() => recordConsent(template, VISIT, nurse, { words: 'Yes I agree', language: 'en', consenter: 'representative', representative: { name: 'Arjun' } }, null, revision))
      .toThrow(/name and relationship/);
    const saved = recordConsent(template, VISIT, nurse, { words: 'Yes I agree', language: 'en', consenter: 'representative',
      representative: { name: 'Arjun', relationship: 'son' }, witnessed: true }, 'ignored for English', revision);
    expect(saved.consent).toMatchObject({ consenter: 'representative', representative: { name: 'Arjun', relationship: 'son' }, machineTranslation: null, witness: { id: nurse.id } });
  });
});

describe('erasing a visit', () => {
  it('removes its forms', () => {
    fillAll();
    const erasure = new Erasure(path);
    erasure.eraseVisit(VISIT, 'admin u_1', 'Patient asked for erasure');
    erasure.close();
    expect(forms.current(VISIT, 'admission')).toBeNull();
  });
});
