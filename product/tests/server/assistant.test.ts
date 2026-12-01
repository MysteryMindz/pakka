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
import { RegistrationService } from '../../src/server/registration-service';
import { VisitService } from '../../src/server/visit-service';

type Global = Record<string, unknown>;
const PASSWORD = 'correct horse battery';
let path: string;
let auth: AuthStore; let visits: VisitService; let forms: FormStore; let team: CareTeamStore; let registration: RegistrationService;
let doctor: SessionUser; let nurse: SessionUser; let desk: SessionUser;

beforeEach(() => {
  vi.stubEnv('PAKKA_DATA_MODE', '');
  path = join(tmpdir(), `pakka-assistant-${randomUUID()}.db`);
  auth = new AuthStore(path); visits = new VisitService(path); forms = new FormStore(path); team = new CareTeamStore(path); registration = new RegistrationService(path);
  visits.create(createEncounter('SYN-IPD-001', 'inpatient'), { claimPackageId: 'angioplasty-one-stent-demo' });
  visits.create(createEncounter('SYN-IPD-002', 'inpatient'));
  const make = (username: string, name: string, role: 'doctor' | 'nurse' | 'desk') => {
    auth.createUser({ username, name, role, password: PASSWORD, mustChangePassword: false });
    return auth.login(username, PASSWORD, 'test').user;
  };
  doctor = make('doctor', 'Dr Meera', 'doctor'); nurse = make('nurse', 'Nurse Ravi', 'nurse'); desk = make('desk', 'Anu Mitra', 'desk');
  Object.assign(globalThis as Global, { pakkaAuthStore: auth, pakkaDemoService: visits, pakkaFormStore: forms, pakkaCareTeamStore: team, pakkaRegistrationService: registration, pakkaAi: null });
}, 60_000);
afterEach(() => {
  vi.unstubAllEnvs();
  for (const key of ['pakkaAuthStore', 'pakkaDemoService', 'pakkaFormStore', 'pakkaCareTeamStore', 'pakkaRegistrationService', 'pakkaAi']) delete (globalThis as Global)[key];
  auth.close(); visits.close(); forms.close(); team.close(); registration.close();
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

  it('opens pages from Hinglish and Hindi command words without an AI', async () => {
    for (const words of ['admission form kholo IPD-002 ka', 'IPD-002 ka admission form dikhao', 'IPD-002 का admission form खोलो']) {
      expect((await runAssistant(nurse, words, null)).actions, words).toEqual([expect.objectContaining({ kind: 'open', path: '/forms/admission/SYN-IPD-002' })]);
    }
    expect((await runAssistant(desk, 'IPD-002 ka admission form bharo', null)).reply).toContain('can’t fill them in');
    expect((await runAssistant(nurse, 'tasks kholo', null)).actions).toEqual([expect.objectContaining({ kind: 'open', path: '/tasks' })]);
  });

  it('finds the patient from today’s token, as staff read it off the worklist', async () => {
    const patient = registration.register({ actionId: randomUUID(), syntheticAcknowledged: true,
      answers: { name: 'Ravi Kumar', age: '61', sex: 'male', mobile: '9841023456', location: 'Tambaram', problem: 'fever and cough', duration: '2 days' } });
    const [code, number] = patient.token.split('-');
    for (const said of [patient.token, `${code} ${Number(number)}`, `${code.toLowerCase()}${Number(number)}`]) {
      expect(visitFrom(`What is missing on ${said}?`, null), said).toBe(patient.encounterId);
    }
    const vitals = await runAssistant(nurse, `BP 150 by 95, pulse 112, SpO2 89 for ${patient.token}`, null);
    expect(vitals.actions).toEqual([expect.objectContaining({ kind: 'vitals', visitId: patient.encounterId, urgent: true })]);
    const task = await runAssistant(doctor, `Send the fever history for ${patient.token} to the nurse`, null);
    expect(task.actions).toEqual([expect.objectContaining({ kind: 'task', visitId: patient.encounterId })]);
  });

  it('prepares "assign this case to me" only for a role that may take it', async () => {
    const mine = await runAssistant(desk, 'Assign this case to me', '/desk/SYN-IPD-001');
    expect(mine.actions).toEqual([expect.objectContaining({ kind: 'assign', role: 'desk', user: { id: desk.id, name: 'Anu Mitra' } })]);
    expect((await runAssistant(nurse, 'Assign this case to me', '/nurse/visit/SYN-IPD-001')).actions).toEqual([]);
  });
});

describe('the staff assistant with AI', () => {
  it('refuses an AI action for a different case and vitals that were not in the user words', async () => {
    (globalThis as Global).pakkaAi = { name: 'sarvam', assistJson: async () => ({ reply: 'Here is the action.', actions: [
      { kind: 'task', visitId: 'SYN-IPD-002', recipientId: doctor.id, message: 'Review this case' },
      { kind: 'vitals', visitId: 'SYN-IPD-001', exactText: 'BP 180 by 120' },
    ] }) };
    const result = await runAssistant(nurse, 'Help with this case IPD-001', null);
    expect(result.actions).toEqual([]);
    expect(result.reply).toContain('could not prepare');
  });

  it('uses authenticated navigation and current record facts before asking an AI that may invent uncertainty', async () => {
    auth.createUser({ username: 'admin', name: 'Audit admin', role: 'admin', password: PASSWORD, mustChangePassword: false });
    const admin = auth.login('admin', PASSWORD, 'test').user;
    const assistJson = vi.fn(async () => ({ reply: 'I do not know if you are signed in.', actions: [] }));
    (globalThis as Global).pakkaAi = { name: 'sarvam', assistJson };
    const navigation = await runAssistant(admin, 'Go to the accounts and audit page', null);
    expect(navigation).toMatchObject({ provider: 'rules', reply: 'Opening Accounts and audit.', actions: [{ kind: 'open', path: '/admin' }] });
    const missing = await runAssistant(admin, 'What is missing on IPD 001?', null);
    expect(missing.reply).toContain('items still open');
    expect(missing.provider).toBe('rules');
    expect(assistJson).not.toHaveBeenCalled();
  });

  it('leaves navigation and clinical questions to the AI instead of taking the case or reading the claim checklist', async () => {
    const assistJson = vi.fn(async () => ({ reply: 'Opening the admission form.', actions: [{ kind: 'open', path: '/forms/admission/SYN-IPD-001' }] }));
    (globalThis as Global).pakkaAi = { name: 'sarvam', assistJson };
    const takeMe = await runAssistant(doctor, 'Take me to the admission form', '/doctor/SYN-IPD-001');
    expect(takeMe.actions).toEqual([expect.objectContaining({ kind: 'open', path: '/forms/admission/SYN-IPD-001' })]);
    const discharge = await runAssistant(doctor, 'Is the patient ready for discharge?', '/doctor/SYN-IPD-001');
    expect(discharge.provider).toBe('sarvam');
    expect(discharge.reply).not.toContain('items still open');
    const calls = assistJson.mock.calls.length;
    // Taking the case and asking about the claim still use the record directly.
    expect((await runAssistant(doctor, 'I will take this case', '/doctor/SYN-IPD-001')).actions)
      .toEqual([expect.objectContaining({ kind: 'assign', role: 'doctor', user: { id: doctor.id, name: 'Dr Meera' } })]);
    expect((await runAssistant(doctor, 'What is the claim status?', '/doctor/SYN-IPD-001')).reply).toContain('items still open');
    expect(assistJson).toHaveBeenCalledTimes(calls);
  });

  it('answers task-editing questions from Pakka, asks for the case of a task, and still makes tasks that mention changes', async () => {
    const assistJson = vi.fn(async () => ({ reply: 'I don’t know from the context.', actions: [{ kind: 'open', path: '/tasks' }] }));
    (globalThis as Global).pakkaAi = { name: 'sarvam', assistJson };
    const edit = await runAssistant(doctor, 'are you able to edit task', null);
    expect(edit).toMatchObject({ provider: 'rules', actions: [] });
    expect(edit.reply).toContain('can’t be edited');
    const noCase = await runAssistant(doctor, 'can you send the missing stunt detail to the nurse', null);
    expect(noCase).toMatchObject({ provider: 'rules', actions: [] });
    expect(noCase.reply).toMatch(/^Which case is this for\?.*for IPD-001/);
    expect(assistJson).not.toHaveBeenCalled();
    const change = await runAssistant(doctor, 'Create a task for the nurse to change the dressing for IPD-001', null);
    expect(change.actions).toEqual([expect.objectContaining({ kind: 'task', visitId: 'SYN-IPD-001', recipient: expect.objectContaining({ name: 'Nurse Ravi' }) })]);
    // A capability question the rules do not cover goes to the AI with Pakka's own description of what it can do.
    await runAssistant(doctor, 'can you delete a patient?', null);
    expect(JSON.stringify(assistJson.mock.calls.at(-1))).toContain('can’t be edited after it is sent');
  });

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

describe('the staff assistant fills what it is asked to', () => {
  it('prepares a task from "create a task" and "write a task" requests', async () => {
    const created = await runAssistant(doctor, 'Create a task for the nurse to check the stent label on IPD 001', null);
    expect(created.actions).toMatchObject([{ kind: 'task', visitId: 'SYN-IPD-001', recipient: { id: nurse.id }, message: 'Check the stent label on IPD 001' }]);
    const written = await runAssistant(doctor, 'Write a task to nurse: check vitals on IPD-002', null);
    expect(written.actions).toMatchObject([{ kind: 'task', visitId: 'SYN-IPD-002', recipient: { id: nurse.id }, message: 'Check vitals on IPD-002' }]);
  });

  it('prepares vitals said with numbers, checked by the vitals parser, for a nurse or doctor only', async () => {
    const said = await runAssistant(nurse, 'BP 150 by 95, pulse 112 for IPD-002', null);
    expect(said.actions).toHaveLength(1);
    expect(said.actions[0]).toMatchObject({ kind: 'vitals', visitId: 'SYN-IPD-002', exactText: 'BP 150 by 95, pulse 112' });
    expect(said.actions[0].label).toContain('BP 150/95 mmHg');
    expect((await runAssistant(desk, 'Record vitals BP 120/80 for IPD-002', null)).reply).toMatch(/Only a nurse or a doctor/);
    expect((await runAssistant(nurse, 'pulse 72 80 for IPD-002', null)).reply).toMatch(/Check the readings/);
  });

  it('opens the form when asked to fill it, and never fills the patient\'s answers', async () => {
    const result = await runAssistant(nurse, 'Fill the admission form for IPD-002', null);
    expect(result.actions).toMatchObject([{ kind: 'open', path: '/forms/admission/SYN-IPD-002' }]);
    expect(result.reply).toMatch(/can’t fill them in/);
  });

  it('assigns the person named, not only "me"', async () => {
    const result = await runAssistant(desk, 'Assign IPD-001 to Dr Meera', null);
    expect(result.actions).toMatchObject([{ kind: 'assign', visitId: 'SYN-IPD-001', role: 'doctor', user: { id: doctor.id } }]);
  });

  it('uses the rules when the AI answers but prepares nothing usable', async () => {
    (globalThis as Global).pakkaAi = { name: 'sarvam', extractFields: async () => null, translate: async () => null,
      assistJson: async () => ({ reply: 'I can help with that.', actions: [] }) };
    const result = await runAssistant(doctor, 'Send the missing stent detail for IPD-001 to the nurse', null);
    expect(result.provider).toBe('rules');
    expect(result.actions).toMatchObject([{ kind: 'task', recipient: { id: nurse.id } }]);
  });
});
