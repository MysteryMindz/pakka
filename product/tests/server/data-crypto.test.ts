import { randomBytes, randomUUID } from 'node:crypto';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createEncounter } from '../../src/domain/model';
import { AuthStore } from '../../src/server/auth-store';
import { BridgeService } from '../../src/server/bridge-service';
import { openBytes, openText, sealBytes, sealText } from '../../src/server/data-crypto';
import { RegistrationService } from '../../src/server/registration-service';
import { VisitService } from '../../src/server/visit-service';

const KEY = randomBytes(32).toString('base64');
afterEach(() => vi.unstubAllEnvs());

describe('field encryption (AES-256-GCM)', () => {
  it('stores plain text when no key is set, and seals it once a key is set', () => {
    vi.stubEnv('PAKKA_DATA_KEY', '');
    expect(sealText('Ramesh Nayak', 'encounter')).toBe('Ramesh Nayak');
    vi.stubEnv('PAKKA_DATA_KEY', KEY);
    const sealed = sealText('Ramesh Nayak', 'encounter');
    expect(sealed).toMatch(/^enc1:/);
    expect(sealed).not.toContain('Ramesh');
    expect(sealText('Ramesh Nayak', 'encounter')).not.toBe(sealed); // a fresh IV every time
    expect(openText(sealed, 'encounter')).toBe('Ramesh Nayak');
    expect(openText('legacy plain row', 'encounter')).toBe('legacy plain row');
  });

  it('refuses a value moved to another field, a tampered value, a wrong key, or a missing key', () => {
    vi.stubEnv('PAKKA_DATA_KEY', KEY);
    const sealed = sealText('मेरे सीने में दर्द है', 'safety_alert');
    expect(() => openText(sealed, 'care_question')).toThrow(/could not be decrypted/);
    // Flip one real bit of the ciphertext. (Overwriting the last base64 characters is not enough: they can hold only
    // padding bits, so the value would sometimes be unchanged and the test would fail at random.)
    const [iv, tag, data] = sealed.slice('enc1:'.length).split('.');
    const bytes = Buffer.from(data, 'base64url');
    bytes[0] ^= 0x01;
    const tampered = `enc1:${iv}.${tag}.${bytes.toString('base64url')}`;
    expect(tampered).not.toBe(sealed);
    expect(() => openText(tampered, 'safety_alert')).toThrow(/could not be decrypted/);
    vi.stubEnv('PAKKA_DATA_KEY', randomBytes(32).toString('base64'));
    expect(() => openText(sealed, 'safety_alert')).toThrow(/wrong PAKKA_DATA_KEY/);
    vi.stubEnv('PAKKA_DATA_KEY', '');
    expect(() => openText(sealed, 'safety_alert')).toThrow(/set PAKKA_DATA_KEY/);
    vi.stubEnv('PAKKA_DATA_KEY', 'too-short');
    expect(() => sealText('x', 'encounter')).toThrow(/32 random bytes/);
  });

  it('seals uploaded document bytes', () => {
    vi.stubEnv('PAKKA_DATA_KEY', KEY);
    const pdf = new TextEncoder().encode('%PDF-1.4 synthetic sticker label 3 x 18 mm');
    const sealed = sealBytes(pdf, 'attachment');
    expect(Buffer.from(sealed).includes(Buffer.from('%PDF'))).toBe(false);
    expect(Buffer.from(openBytes(sealed, 'attachment')).toString()).toBe(Buffer.from(pdf).toString());
    expect(Buffer.from(openBytes(pdf, 'attachment')).toString()).toBe(Buffer.from(pdf).toString()); // legacy plain bytes
  });
});

describe('patient data at rest', () => {
  it('keeps names, words and records unreadable in the database file but readable through the app', async () => {
    vi.stubEnv('PAKKA_DATA_KEY', KEY);
    const path = join(tmpdir(), `pakka-enc-${randomUUID()}.db`);
    const registration = new RegistrationService(path);
    const visits = new VisitService(path);
    const auth = new AuthStore(path);
    const bridge = new BridgeService(null, path);
    try {
      const receipt = registration.register({ actionId: randomUUID(), syntheticAcknowledged: true,
        answers: { name: 'Ramesh Nayak', age: '45', sex: 'male', mobile: '9841023456', location: 'Ganjam Odisha', problem: 'Fever and body pain', duration: '3 days' } });
      const id = receipt.encounterId;
      registration.createSafetyAlert({ exactText: 'Ramesh has chest pain', actionId: randomUUID() });
      auth.createPatientForVisit(id, 'Ramesh Nayak');
      visits.askCareQuestion({ encounterId: id, actionId: randomUUID(), exactText: 'Can Ramesh drink tea?' });
      await bridge.addTurn({ encounterId: id, encounter: null, speaker: 'patient', language: 'en', exactText: 'Ramesh feels hot at night', actionId: randomUUID() });

      const raw = new DatabaseSync(path);
      const dump = ['SELECT payload AS v FROM encounters', 'SELECT exact_text AS v FROM care_questions', 'SELECT exact_text AS v FROM safety_alerts',
        'SELECT exact_text AS v FROM bridge_turns', 'SELECT name AS v FROM staff_users', 'SELECT result_json AS v FROM actions']
        .flatMap(sql => (raw.prepare(sql).all() as { v: string }[]).map(row => String(row.v))).join('\n');
      raw.close();
      expect(dump).not.toMatch(/Ramesh|9841023456|Fever/);

      // The app still reads everything back.
      expect(registration.get(id)?.encounter.facts.find(fact => fact.kind === 'registration_name')?.value).toBe('Ramesh Nayak');
      expect(visits.listCareQuestions(id)[0].exactText).toBe('Can Ramesh drink tea?');
      expect(registration.listSafetyAlerts()[0].exactText).toBe('Ramesh has chest pain');
      expect(bridge.list(id, 'doctor')[0].exactText).toBe('Ramesh feels hot at night');
      expect(auth.getUser(auth.listUsers()[0]?.id ?? '')?.name ?? 'no staff').toBe('no staff');
    } finally {
      registration.close(); visits.close(); auth.close(); bridge.close();
      rmSync(path, { force: true });
    }
  });

  it('still reads rows written before encryption was switched on, and seals them when rewritten', () => {
    const path = join(tmpdir(), `pakka-legacy-${randomUUID()}.db`);
    vi.stubEnv('PAKKA_DATA_KEY', '');
    const before = new VisitService(path);
    before.create(createEncounter('SYN-OPD-legacy', 'opd'));
    before.close();
    vi.stubEnv('PAKKA_DATA_KEY', KEY);
    const after = new VisitService(path);
    try {
      expect(after.get('SYN-OPD-legacy')?.encounter.kind).toBe('opd');
      after.askCareQuestion({ encounterId: 'SYN-OPD-legacy', actionId: randomUUID(), exactText: 'When do I come back?' });
      const raw = new DatabaseSync(path);
      expect(String((raw.prepare('SELECT exact_text AS v FROM care_questions').get() as { v: string }).v)).toMatch(/^enc1:/);
      raw.close();
    } finally {
      after.close();
      rmSync(path, { force: true });
    }
  });
});
