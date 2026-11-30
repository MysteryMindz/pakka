import { randomUUID } from 'node:crypto';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { authStore } from '../../src/server/auth';
import { DEMO_ID, demoService } from '../../src/server/demo';
import { seedDemoData } from '../../src/server/demo-seed';
import { formStore } from '../../src/server/form-store';
import { registrationService } from '../../src/server/registration-demo';
import { indiaDay } from '../../src/server/registration-service';
import { taskStore } from '../../src/server/task-store';

type Global = Record<string, unknown>;
const SINGLETONS = ['pakkaAuthStore', 'pakkaDemoService', 'pakkaRegistrationService', 'pakkaVitalsService', 'pakkaFormStore', 'pakkaTaskStore', 'pakkaCareTeamStore'];
const ON = { PAKKA_BOOTSTRAP_DEMO_STAFF: '1' };
let path: string;

function closeAll() {
  for (const key of SINGLETONS) {
    const store = (globalThis as Global)[key] as { close?: () => void } | undefined;
    store?.close?.();
    delete (globalThis as Global)[key];
  }
}

beforeEach(() => {
  path = join(tmpdir(), `pakka-demo-seed-${randomUUID()}.db`);
  vi.stubEnv('PAKKA_DATA_MODE', '');
  vi.stubEnv('PAKKA_DB_PATH', path);
  closeAll();
  for (const role of ['doctor', 'nurse', 'desk'] as const) {
    authStore().createUser({ username: role, name: `Demo ${role}`, role, password: 'correct horse battery', mustChangePassword: false });
  }
}, 60_000);

afterEach(() => {
  closeAll();
  vi.unstubAllEnvs();
  rmSync(path, { force: true });
});

describe('demo data at startup', () => {
  it('does nothing unless the demo logins or a bootstrap admin are configured', () => {
    expect(seedDemoData({})).toBeNull();
    expect(seedDemoData({ PAKKA_BOOTSTRAP_DEMO_STAFF: '0' })).toBeNull();
    expect(registrationService().listForDay(indiaDay())).toHaveLength(0);
  });

  it('with only a bootstrap admin, fills every screen and the admin stands in for the missing logins', () => {
    for (const user of authStore().listUsers()) authStore().updateUser(user.id, { disabled: true });
    authStore().createUser({ username: 'admin', name: 'Admin', role: 'admin', password: 'correct horse battery', mustChangePassword: false });
    expect(seedDemoData({ PAKKA_BOOTSTRAP_ADMIN_USERNAME: 'admin' })).toEqual({ patients: 4, alerts: 1, implant: true, formSections: 2 });
    expect(registrationService().listForDay(indiaDay())).toHaveLength(4);
    expect(registrationService().listSafetyAlerts()).toHaveLength(1);
    expect(formStore().current('SYN-IPD-002', 'admission')!.confirmedSections).toEqual(['about', 'contact']);
  });

  it('fills every screen from the patients\' own words, in three languages', () => {
    expect(seedDemoData(ON)).toEqual({ patients: 4, alerts: 1, implant: true, formSections: 2 });

    const today = registrationService().listForDay(indiaDay()).map(item => item.record.encounter.facts);
    const value = (facts: { kind: string; value: string }[], kind: string) => facts.find(fact => fact.kind === kind)?.value;
    expect(today.map(facts => value(facts, 'registration_name'))).toEqual(['सुनीता शर्मा', 'முருகன்', 'Ravi Kumar', 'Anita Rao']);
    expect(today.map(facts => value(facts, 'registration_age'))).toEqual(['52', '45', '61', '34']);
    expect(today.map(facts => value(facts, 'registration_language'))).toEqual(['hi', 'ta', 'en', 'en']);
    expect(value(today[1], 'registration_duration')).toBe('2 weeks');

    const alerts = registrationService().listSafetyAlerts();
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({ source: 'vitals', status: 'pending' });
    expect(alerts[0].exactText).toContain('SpO2 89');

    const implant = demoService().get(DEMO_ID)!.encounter.facts.find(fact => fact.id === 'implant-size');
    expect(implant).toMatchObject({ status: 'proposed', value: '3.0 × 28 mm' });
    const doctor = authStore().login('doctor', 'correct horse battery', 'test').user;
    expect(taskStore().list(doctor, 'inbox').map(task => task.encounterId)).toEqual([DEMO_ID]);

    const form = formStore().current('SYN-IPD-002', 'admission')!;
    expect(form.confirmedSections).toEqual(['about', 'contact']);
    expect(form.answers.name.value).toBe('कमला देवी');
    expect(form.answers.age.value).toBe('66');
    expect(form.answers.kin_name.value).toBe('अर्जुन');
    expect(form.answers.kin_relationship.value).toBe('son');
  });

  it('adds nothing the second time', () => {
    seedDemoData(ON);
    expect(seedDemoData(ON)).toEqual({ patients: 0, alerts: 0, implant: false, formSections: 0 });
    expect(registrationService().listForDay(indiaDay())).toHaveLength(4);
  });
});
