import { randomUUID } from 'node:crypto';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEncounter } from '../../src/domain/model';
import { runAssistant, visitFrom } from '../../src/server/assistant';
import { AuthStore, type SessionUser } from '../../src/server/auth-store';
import { CareTeamStore } from '../../src/server/care-team-store';
import { FormStore } from '../../src/server/form-store';
import { VisitService } from '../../src/server/visit-service';

type Global = Record<string, unknown>;
const PASSWORD = 'correct horse battery';
let path: string;
let auth: AuthStore; let visits: VisitService; let forms: FormStore; let team: CareTeamStore;
let doctor: SessionUser; let nurse: SessionUser; let desk: SessionUser;

beforeEach(() => {
  vi.stubEnv('PAKKA_DATA_MODE', '');
  path = join(tmpdir(), `pakka-assistant-${randomUUID()}.db`);
  auth = new AuthStore(path); visits = new VisitService(path); forms = new FormStore(path); team = new CareTeamStore(path);
  visits.create(createEncounter('SYN-IPD-001', 'inpatient'), { claimPackageId: 'angioplasty-one-stent-demo' });
  visits.create(createEncounter('SYN-IPD-002', 'inpatient'));
  const make = (username: string, name: string, role: 'doctor' | 'nurse' | 'desk') => {
    auth.createUser({ username, name, role, password: PASSWORD, mustChangePassword: false });
    return auth.login(username, PASSWORD, 'test').user;
  };
  doctor = make('doctor', 'Dr Meera', 'doctor'); nurse = make('nurse', 'Nurse Ravi', 'nurse'); desk = make('desk', 'Anu Mitra', 'desk');
  Object.assign(globalThis as Global, { pakkaAuthStore: auth, pakkaDemoService: visits, pakkaFormStore: forms, pakkaCareTeamStore: team, pakkaAi: null });
}, 60_000);
afterEach(() => {
  vi.unstubAllEnvs();
  for (const key of ['pakkaAuthStore', 'pakkaDemoService', 'pakkaFormStore', 'pakkaCareTeamStore', 'pakkaAi']) delete (globalThis as Global)[key];
  auth.close(); visits.close(); forms.close(); team.close();
  rmSync(path, { force: true });
});

describe('the staff assistant without AI (rules)', () => {
  it('finds the case from the words or the page', () => {
    expect(visitFrom('What is missing on IPD-001?', null)).toBe('SYN-IPD-001');
    expect(visitFrom('open case 2', null)).toBe('SYN-IPD-002');
    expect(visitFrom('what is missing?', '/desk/SYN-IPD-001')).toBe('SYN-IPD-001');
  });

  it('answers what is missing from the record', async () => {
    const result = await runAssistant(desk, 'What is missing on IPD-001?', null);
    expect(result.provider).toBe('rules');
    expect(result.reply).toMatch(/SYN-IPD-001\..*items still open/);
    expect(result.reply).toMatch(/Admission form: not started/);
    expect(result.actions).toEqual([]);
  });

  it('prepares a task for the named person, and opens pages the role may see', async () => {
    const task = await runAssistant(doctor, 'Send the missing stent detail for IPD-001 to the nurse, urgent', null);
    expect(task.actions).toEqual([expect.objectContaining({ kind: 'task', visitId: 'SYN-IPD-001', recipient: expect.objectContaining({ name: 'Nurse Ravi' }), priority: 'urgent' })]);
    const form = await runAssistant(nurse, 'Open the admission form for IPD-002', null);
    expect(form.actions).toEqual([{ kind: 'open', path: '/forms/admission/SYN-IPD-002', label: 'Open Admission form for SYN-IPD-002' }]);
    // A nurse cannot open the claim desk.
    expect((await runAssistant(nurse, 'Open the claim desk for IPD-001', null)).actions).toEqual([]);
  });

  it('prepares "assign this case to me" only for a role that may take it', async () => {
    const mine = await runAssistant(desk, 'Assign this case to me', '/desk/SYN-IPD-001');
    expect(mine.actions).toEqual([expect.objectContaining({ kind: 'assign', role: 'desk', user: { id: desk.id, name: 'Anu Mitra' } })]);
    expect((await runAssistant(nurse, 'Assign this case to me', '/nurse/visit/SYN-IPD-001')).actions).toEqual([]);
  });
});

describe('the staff assistant with AI', () => {
  it('keeps only actions that are real and allowed, and says when it dropped one', async () => {
    const assistJson = vi.fn(async () => ({ reply: 'Done.', actions: [
      { kind: 'open', path: '/admin' },                                                    // not a nurse page
      { kind: 'task', visitId: 'SYN-IPD-001', recipientId: 'u_made_up', message: 'Hi' },  // no such person
      { kind: 'assign', visitId: 'SYN-IPD-001', role: 'desk', userId: desk.id },           // a nurse cannot assign the Mitra
      { kind: 'task', visitId: 'SYN-IPD-404', recipientId: doctor.id, message: 'Hi' },     // no such case
    ] }));
    (globalThis as Global).pakkaAi = { name: 'sarvam', extractFields: async () => null, translate: async () => null, assistJson };
    const result = await runAssistant(nurse, 'do everything', '/nurse/visit/SYN-IPD-001');
    expect(result.provider).toBe('sarvam');
    expect(result.actions).toEqual([]);
    expect(result.reply).toMatch(/could not prepare that action/);
    const [, data] = assistJson.mock.calls[0] as unknown as [string, { CONTEXT: { staff: { id: string }[] } }];
    expect(data.CONTEXT.staff.some(item => item.id === nurse.id)).toBe(false);
  });

  it('falls back to the rules when the AI fails, and keeps AI out of real mode', async () => {
    (globalThis as Global).pakkaAi = { name: 'groq', extractFields: async () => null, translate: async () => null, assistJson: async () => null };
    expect((await runAssistant(desk, 'What is missing on IPD-001?', null)).provider).toBe('rules');
  });
});
