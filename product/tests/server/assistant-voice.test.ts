import { randomUUID } from 'node:crypto';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEncounter } from '../../src/domain/model';
import { runAssistant } from '../../src/server/assistant';
import { AuthStore, type SessionUser } from '../../src/server/auth-store';
import { CareTeamStore } from '../../src/server/care-team-store';
import { FormStore } from '../../src/server/form-store';
import { RegistrationService } from '../../src/server/registration-service';
import { TaskStore } from '../../src/server/task-store';
import { VisitService } from '../../src/server/visit-service';
import { VitalsService } from '../../src/server/vitals-service';
import { VoiceLogStore } from '../../src/server/voice-log-store';

type Global = Record<string, unknown>;
const PASSWORD = 'correct horse battery';
const KEYS = ['pakkaAuthStore', 'pakkaDemoService', 'pakkaFormStore', 'pakkaCareTeamStore', 'pakkaRegistrationService', 'pakkaTaskStore', 'pakkaVitalsService', 'pakkaAi'];
let path: string;
let auth: AuthStore; let visits: VisitService; let forms: FormStore; let team: CareTeamStore; let registration: RegistrationService; let tasks: TaskStore; let vitals: VitalsService;
let doctor: SessionUser; let nurse: SessionUser; let desk: SessionUser;

beforeEach(() => {
  vi.stubEnv('PAKKA_DATA_MODE', '');
  path = join(tmpdir(), `pakka-assistant-voice-${randomUUID()}.db`);
  auth = new AuthStore(path); visits = new VisitService(path); forms = new FormStore(path); team = new CareTeamStore(path);
  registration = new RegistrationService(path); tasks = new TaskStore(path); vitals = new VitalsService(path);
  visits.create(createEncounter('SYN-IPD-001', 'inpatient'), { claimPackageId: 'angioplasty-one-stent-demo' });
  visits.create(createEncounter('SYN-IPD-002', 'inpatient'));
  const make = (username: string, name: string, role: 'doctor' | 'nurse' | 'desk') => {
    auth.createUser({ username, name, role, password: PASSWORD, mustChangePassword: false });
    return auth.login(username, PASSWORD, 'test').user;
  };
  doctor = make('doctor', 'Dr Meera', 'doctor'); nurse = make('nurse', 'Nurse Ravi', 'nurse'); desk = make('desk', 'Anu Mitra', 'desk');
  Object.assign(globalThis as Global, { pakkaAuthStore: auth, pakkaDemoService: visits, pakkaFormStore: forms, pakkaCareTeamStore: team,
    pakkaRegistrationService: registration, pakkaTaskStore: tasks, pakkaVitalsService: vitals, pakkaAi: null });
}, 60_000);
afterEach(() => {
  vi.unstubAllEnvs();
  for (const key of KEYS) delete (globalThis as Global)[key];
  auth.close(); visits.close(); forms.close(); team.close(); registration.close(); tasks.close(); vitals.close();
  rmSync(path, { force: true });
});

const register = (name: string) => registration.register({ actionId: randomUUID(), syntheticAcknowledged: true,
  answers: { name, age: '52', sex: 'female', mobile: '9841023456', location: 'Tambaram', problem: 'fever', duration: '2 days' } });

describe('conversation memory and follow-ups', () => {
  it('remembers the case, and "send that" carries what Pakka just said', async () => {
    const first = await runAssistant(desk, 'What is missing on IPD-001?', null);
    expect(first.memory.visitId).toBe('SYN-IPD-001');
    const next = await runAssistant(desk, 'OK, send that to the nurse', null, { visitId: first.memory.visitId, reply: first.reply });
    expect(next.actions).toEqual([expect.objectContaining({ kind: 'task', visitId: 'SYN-IPD-001', message: expect.stringContaining('items still open') })]);
  });

  it('makes a prepared task urgent, corrects a number, moves cards to another case, and cancels', async () => {
    const task = await runAssistant(doctor, 'Send the stent question for IPD-001 to the nurse', null);
    const urgent = await runAssistant(doctor, 'make it urgent', null, { visitId: task.memory.visitId, last: task.actions });
    expect(urgent.actions).toEqual([expect.objectContaining({ kind: 'task', priority: 'urgent' })]);

    const said = await runAssistant(nurse, 'BP 150 by 95 for IPD-002', null);
    const fixed = await runAssistant(nurse, 'nahi, 95 nahi 85', null, { visitId: said.memory.visitId, last: said.actions });
    expect(fixed.actions).toEqual([expect.objectContaining({ kind: 'vitals', exactText: 'BP 150 by 85' })]);
    expect(fixed.reply).toContain('Changed 95 to 85');

    const same = await runAssistant(nurse, 'same for IPD one', null, { visitId: fixed.memory.visitId, last: fixed.actions });
    expect(same.actions).toEqual([expect.objectContaining({ kind: 'vitals', visitId: 'SYN-IPD-001' })]);
    expect((await runAssistant(nurse, 'cancel that', null, { last: same.actions })).actions).toEqual([]);
  });

  it('asks about a case that does not exist instead of using another', async () => {
    const result = await runAssistant(nurse, 'BP 120 by 80 for IPD-009', null);
    expect(result.actions).toEqual([]);
    expect(result.reply).toMatch(/can’t find case IPD-009\. Did you mean IPD-002 or IPD-001\?/);
  });
});

describe('spoken words in three languages', () => {
  it('reads case ids said as words', async () => {
    expect((await runAssistant(desk, 'what is missing on ai pee dee zero zero one', null)).reply).toMatch(/^SYN-IPD-001\./);
  });
  it('takes Hinglish and Tamil task and page words', async () => {
    const hinglish = await runAssistant(doctor, 'IPD-001 ka stent detail nurse ko bhejo, urgent', null);
    expect(hinglish.actions).toEqual([expect.objectContaining({ kind: 'task', priority: 'urgent', recipient: expect.objectContaining({ name: 'Nurse Ravi' }) })]);
    expect((hinglish.actions[0] as { message: string }).message).not.toMatch(/bhejo/);
    expect((await runAssistant(nurse, 'IPD-002 படிவம் திற', null)).actions).toEqual([expect.objectContaining({ kind: 'open', path: '/forms/admission/SYN-IPD-002' })]);
    expect((await runAssistant(nurse, 'tasks thira', null)).actions).toEqual([expect.objectContaining({ kind: 'open', path: '/tasks' })]);
  });
});

describe('several requests in one breath', () => {
  it('prepares vitals and a task to the doctor about them', async () => {
    const result = await runAssistant(nurse, 'BP 150 by 95 for IPD-002 and tell the doctor', null);
    expect(result.actions).toEqual([
      expect.objectContaining({ kind: 'vitals', visitId: 'SYN-IPD-002' }),
      expect.objectContaining({ kind: 'task', visitId: 'SYN-IPD-002', recipient: expect.objectContaining({ name: 'Dr Meera' }), message: expect.stringContaining('BP 150 by 95') }),
    ]);
  });
  it('keeps one request that only says "and"', async () => {
    const result = await runAssistant(doctor, 'Send the stent size and the label photo for IPD-001 to the nurse', null);
    expect(result.actions).toHaveLength(1);
  });
});

describe('answers from the record', () => {
  it('reads my tasks and the alerts waiting', async () => {
    tasks.create({ actionId: randomUUID(), encounterId: 'SYN-IPD-001', sender: doctor, recipient: { id: nurse.id, name: nurse.name, role: 'nurse' },
      title: 'Check the stent label', message: 'Check the stent label', transcript: 'x', priority: 'urgent' });
    const mine = await runAssistant(nurse, 'read my tasks', null);
    expect(mine.reply).toMatch(/1 open task, 1 urgent.*Urgent: Check the stent label \(IPD-001, from Dr Meera\)/);
    expect((await runAssistant(nurse, 'mere pending kaam', null)).reply).toContain('Check the stent label');
    expect((await runAssistant(nurse, 'any urgent alerts?', null)).reply).toContain('No safety alerts');
  });

  it('finds a patient by name, lists low SpO2 and urgent cases', async () => {
    const patient = register('Sunita Sharma');
    expect((await runAssistant(nurse, 'Where is Sunita Sharma?', null)).reply).toContain(patient.token);
    expect((await runAssistant(nurse, 'sunita kahan hai', null)).reply).toContain(patient.room);
    vitals.save({ encounterId: patient.encounterId, exactText: 'SpO2 89', readings: (await runAssistant(nurse, `SpO2 89 for ${patient.token}`, null)).actions[0] && (
      (await runAssistant(nurse, `SpO2 89 for ${patient.token}`, null)).actions[0] as { readings: unknown }).readings, actionId: randomUUID(), age: 52, by: { name: 'n', role: 'nurse' } });
    expect((await runAssistant(nurse, 'which patients have SpO2 below 92', null)).reply).toMatch(/1 patient with SpO2 below 92.*Sunita Sharma.*89/);
    expect((await runAssistant(doctor, 'aaj ke urgent cases', null)).reply).toContain('Sunita Sharma');
    expect((await runAssistant(desk, 'which patients have SpO2 below 92', null)).reply).toContain('nurses and doctors');
  });

  it('gives a handover built from the record', async () => {
    const result = await runAssistant(nurse, 'handover bana do', null);
    expect(result.reply).toMatch(/^Handover from Nurse Ravi.*No open tasks for me.*Check it before you hand over\./);
  });

  it('prepares a reminder, and asks for the time or the case when missing', async () => {
    const result = await runAssistant(nurse, 'remind me in 30 minutes to recheck BP for IPD-002', null);
    expect(result.actions).toEqual([expect.objectContaining({ kind: 'reminder', visitId: 'SYN-IPD-002', message: 'Recheck BP', dueInMinutes: 30 })]);
    expect((await runAssistant(nurse, 'remind me to recheck BP for IPD-002', null)).reply).toMatch(/^When\?/);
    expect((await runAssistant(nurse, 'remind me in 10 minutes to recheck BP', null)).reply).toMatch(/^Which case/);
  });

  it('calls only the next token, and refuses to mark a document received by voice', async () => {
    const first = register('Asha');
    const second = register('Banu');
    const call = await runAssistant(desk, `call token ${Number(first.token.split('-')[1])}`, null);
    expect(call.actions).toEqual([expect.objectContaining({ kind: 'call_next', token: first.token })]);
    expect((await runAssistant(desk, `${second.token} ko bulao`, null)).reply).toContain('is not next');
    const mark = await runAssistant(desk, 'mark the discharge summary received for IPD-001', null);
    expect(mark.reply).toContain('can’t be marked received by voice');
    expect(mark.actions).toEqual([expect.objectContaining({ kind: 'open', path: '/desk/SYN-IPD-001' })]);
  });
});

describe('voice log', () => {
  it('records requests and outcomes, and counts only what was measured', () => {
    const log = new VoiceLogStore(path);
    const id = log.record({ user: nurse, input: 'voice', language: 'hi', heard: 'BP 150 by 95', reply: 'ok', encounterId: 'SYN-IPD-002', prepared: ['vitals'], provider: 'rules', replyMs: 40 });
    expect(log.outcome(id, doctor, { kind: 'vitals', via: 'voice', ok: true, ms: 3000 })).toBe(false); // someone else's
    expect(log.outcome(id, nurse, { kind: 'task', via: 'voice', ok: true, ms: 3000 })).toBe(false); // not prepared
    expect(log.outcome(id, nurse, { kind: 'vitals', via: 'voice', ok: true, ms: 3000 })).toBe(true);
    const day = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
    expect(log.stats(nurse, day)).toMatchObject({ requests: 1, byInput: { voice: 1, typed: 0 }, byLanguage: { hi: 1 }, confirmed: { voice: 1, tap: 0 }, medianMsToDone: { voice: 3000, tap: null } });
    expect(log.list(doctor)).toEqual([]);
    expect(log.list(nurse)[0]).toMatchObject({ heard: 'BP 150 by 95', outcomes: [expect.objectContaining({ via: 'voice' })] });
    log.close();
  });
});

describe('a correction keeps the other cards', () => {
  it('changes the number in the vitals and in the task that quotes them', async () => {
    const both = await runAssistant(nurse, 'BP 150 by 95 for IPD-002 and tell the doctor', null);
    const fixed = await runAssistant(nurse, '95 nahi 85', null, { visitId: both.memory.visitId, last: both.actions });
    expect(fixed.actions).toEqual([
      expect.objectContaining({ kind: 'vitals', exactText: 'BP 150 by 85' }),
      expect.objectContaining({ kind: 'task', message: expect.stringContaining('BP 150 by 85') }),
    ]);
  });
});

describe('printing by voice', () => {
  it('opens the right printout for the role, with the print dialog ready', async () => {
    expect((await runAssistant(doctor, 'IPD-001 ka care plan print karo', null)).actions)
      .toEqual([expect.objectContaining({ kind: 'open', path: '/print/care-plan/SYN-IPD-001?auto=1' })]);
    expect((await runAssistant(nurse, 'print my handover', null)).actions).toEqual([expect.objectContaining({ path: '/print/handover?auto=1' })]);
    expect((await runAssistant(nurse, 'print this', '/nurse/visit/SYN-IPD-002')).actions).toEqual([expect.objectContaining({ path: '/print/vitals/SYN-IPD-002?auto=1' })]);
    expect((await runAssistant(desk, 'claim checklist print kar do for IPD 1', null)).actions).toEqual([expect.objectContaining({ path: '/print/claim/SYN-IPD-001?auto=1' })]);
  });
  it('refuses a printout the role cannot see, and asks for the case', async () => {
    const refused = await runAssistant(nurse, 'print the claim checklist for IPD-001', null);
    expect(refused.actions).toEqual([]);
    expect(refused.reply).toMatch(/can’t print/);
    expect((await runAssistant(doctor, 'print the care plan', null)).reply).toMatch(/^Which case\?/);
  });
});

describe('patient history', () => {
  it('shows each role only what it may see, and the assistant opens it', async () => {
    const { HealthIdStore } = await import('../../src/server/health-id-store');
    const { patientHistory } = await import('../../src/server/patient-history');
    const ids = new HealthIdStore(path);
    (globalThis as Record<string, unknown>).pakkaHealthIdStore = ids;
    try {
      const first = register('सुनीता शर्मा');
      const second = register('Sunita Sharma again');
      // The same patient, linked by ABHA across two visits.
      ids.setLink({ encounterId: first.encounterId, abha: '91-1111-2222-3333', address: null, method: 'existing', by: 'Desk' });
      ids.setLink({ encounterId: second.encounterId, abha: '91-1111-2222-3333', address: null, method: 'existing', by: 'Desk' });
      const nurseView = patientHistory(second.encounterId, nurse)!;
      expect(nurseView.scope).toBe('clinical');
      expect(nurseView.visits.map(visit => visit.encounterId)).toEqual([second.encounterId, first.encounterId]);
      expect(nurseView.visits[0].vitals).toEqual([]);
      const deskView = patientHistory(second.encounterId, desk)!;
      expect(deskView.scope).toBe('desk');
      expect(deskView.visits[0].vitals).toBeUndefined(); // the desk does not see vitals or alerts
      expect(deskView.visits[0].alerts).toBeUndefined();
      expect(patientHistory(first.encounterId, nurse)!.patient).toMatchObject({ name: 'Sunita Sharma', original: 'सुनीता शर्मा', abha: 'XX-XXXX-XXXX-3333' });
    } finally { ids.close(); delete (globalThis as Record<string, unknown>).pakkaHealthIdStore; }
    expect((await runAssistant(doctor, 'IPD-001 ki history dikhao', null)).actions).toEqual([expect.objectContaining({ kind: 'open', path: '/history/SYN-IPD-001' })]);
    expect((await runAssistant(doctor, 'IPD-001 ke purane records dikhao', null)).actions).toEqual([expect.objectContaining({ kind: 'open', path: '/doctor/SYN-IPD-001#health-id' })]);
  });
});
