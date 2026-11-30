import { describe, expect, it, vi } from 'vitest';
import { createEncounter, type Encounter } from '../../src/domain/model';
import { AuthStore, type SessionUser } from '../../src/server/auth-store';
import { TaskStore } from '../../src/server/task-store';
import { CareTeamStore } from '../../src/server/care-team-store';
import { automateClaimWorkflow, runClaimWorkflow, workflowStage } from '../../src/server/workflow-automation';
import type { VisitSnapshot } from '../../src/server/store';

const password = 'correct horse battery';
const session = (user: ReturnType<AuthStore['createUser']>): SessionUser => ({ kind: 'staff', id: user.id, username: user.username, name: user.name, role: user.role as 'doctor' | 'desk', mustChangePassword: false });

function snapshot(encounter: Encounter, attachment: VisitSnapshot['attachments'][number] | null = null, claimPack: 'not_created' | 'current' = 'not_created'): VisitSnapshot {
  return { encounter, attachments: attachment ? [attachment] : [], acknowledgment: null,
    claimPackage: { ruleId: 'angioplasty-one-stent-demo', ruleVersion: 'synthetic-1', selectedBy: { name: 'Synthetic demo seed', role: 'system' }, at: '2026-11-30T00:00:00Z' },
    outputs: { patient_playback: { status: 'not_created', sourceRevision: null }, teachback: { status: 'not_created', sourceRevision: null }, claim_pack: { status: claimPack, sourceRevision: claimPack === 'current' ? encounter.revision : null } }, events: [] };
}

const fact = (status: 'proposed' | 'confirmed', revision: number) => ({ id: 'implant-size', kind: 'implant_detail' as const, value: '3 × 18 mm', status, revision, source: { kind: 'staff_turn' as const, id: `answer-${revision}`, exactText: '3 by 18 mm' } });
const label = { id: 'stent-label', name: 'stent.png', mime: 'image/png', sha256: 'hash', bytes: 100, uploadedRevision: 2, reviewedValue: null, reviewedBy: null, reviewedAt: null };
const reviewed = { ...label, reviewedValue: '3 × 18 mm', reviewedBy: 'Mitra Priya', reviewedAt: new Date().toISOString() };

function setup(extraDoctors = 0) {
  const auth = new AuthStore(':memory:');
  const tasks = new TaskStore(':memory:');
  const careTeam = new CareTeamStore(':memory:');
  const doctor = session(auth.createUser({ username: 'dr.meera', name: 'Dr Meera', role: 'doctor', password, mustChangePassword: false }));
  const desk = session(auth.createUser({ username: 'mitra.priya', name: 'Mitra Priya', role: 'desk', password, mustChangePassword: false }));
  for (let index = 0; index < extraDoctors; index++) auth.createUser({ username: `dr.extra${index}`, name: `Dr Extra ${index}`, role: 'doctor', password, mustChangePassword: false });
  const open = (user: SessionUser) => tasks.list(user, 'inbox').filter(task => task.status === 'sent' || task.status === 'acknowledged');
  return { auth, tasks, careTeam, doctor, desk, open, done: () => { auth.close(); tasks.close(); careTeam.close(); } };
}

describe('claim workflow automation', () => {
  it('names each step from the server checklist', () => {
    const encounter = createEncounter('SYN-IPD-001', 'inpatient');
    expect(workflowStage(snapshot(encounter))).toBe('doctor_answer');
    expect(workflowStage(snapshot({ ...encounter, revision: 1, facts: [fact('proposed', 1)] }))).toBe('doctor_confirm');
    const confirmed = { ...encounter, revision: 2, facts: [fact('confirmed', 2)] };
    expect(workflowStage(snapshot(confirmed))).toBe('desk_document');
    expect(workflowStage(snapshot(confirmed, label))).toBe('desk_review');
    expect(workflowStage(snapshot(confirmed, reviewed))).toBe('doctor_signoff');
    expect(workflowStage(snapshot(confirmed, reviewed, 'current'))).toBe('desk_download');
    expect(workflowStage(snapshot(createEncounter('SYN-OPD-001', 'opd')))).toBeNull();
  });

  it('keeps one open task per step, and closes the old step when the case moves on', () => {
    const { tasks, auth, careTeam, doctor, desk, open, done } = setup();
    const encounter = createEncounter('SYN-IPD-001', 'inpatient');
    expect(runClaimWorkflow(snapshot(encounter), desk, { auth, tasks, careTeam })).toMatchObject({ status: 'sent', recipientName: 'Dr Meera' });
    expect(runClaimWorkflow(snapshot({ ...encounter, revision: 5 }), desk, { auth, tasks, careTeam }).status).toBe('already_open');
    expect(open(doctor)).toHaveLength(1);

    // The doctor confirms: the "answer" task closes itself and the desk gets the document step.
    const confirmed = snapshot({ ...encounter, revision: 6, facts: [fact('confirmed', 6)] });
    expect(runClaimWorkflow(confirmed, doctor, { auth, tasks, careTeam }).status).toBe('sent');
    expect(open(doctor)).toHaveLength(0);
    const closed = tasks.list(doctor, 'inbox')[0];
    expect(closed.status).toBe('completed');
    expect(tasks.events(closed.id, doctor).at(-1)?.note).toMatch(/Closed automatically/);
    expect(open(desk).map(task => task.title)).toEqual(['Attach the required document']);
    done();
  });

  it('does not task the person who is already doing the next step', () => {
    const { tasks, auth, careTeam, desk, open, done } = setup();
    const uploaded = snapshot({ ...createEncounter('SYN-IPD-001', 'inpatient'), revision: 2, facts: [fact('confirmed', 1)] }, label);
    expect(runClaimWorkflow(uploaded, desk, { auth, tasks, careTeam })).toEqual({ status: 'choose_recipient', role: 'desk' });
    expect(open(desk)).toHaveLength(0);
    done();
  });

  it('never guesses between several people with the same role', () => {
    const { tasks, auth, careTeam, doctor, desk, open, done } = setup(1);
    expect(runClaimWorkflow(snapshot(createEncounter('SYN-IPD-001', 'inpatient')), desk, { auth, tasks, careTeam })).toEqual({ status: 'choose_recipient', role: 'doctor' });
    expect(open(doctor)).toHaveLength(0);
    done();
  });

  it('never changes the case it reads', () => {
    const { tasks, auth, careTeam, desk, done } = setup();
    const before = snapshot({ ...createEncounter('SYN-IPD-001', 'inpatient'), revision: 3, facts: [fact('proposed', 3)] }, label);
    const copy = structuredClone(before);
    runClaimWorkflow(before, desk, { auth, tasks, careTeam });
    expect(before).toEqual(copy);
    done();
  });

  it('a task-store failure never fails the clinical save that triggered it', () => {
    const { tasks, auth, careTeam, desk, done } = setup();
    vi.spyOn(tasks, 'openWorkflowTasks').mockImplementation(() => { throw new Error('database is locked'); });
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(automateClaimWorkflow(snapshot(createEncounter('SYN-IPD-001', 'inpatient')), desk, { auth, tasks, careTeam })).toBe(false);
    expect(log).toHaveBeenCalledOnce();
    expect(() => runClaimWorkflow(snapshot(createEncounter('SYN-IPD-001', 'inpatient')), desk, { auth, tasks, careTeam })).toThrow('database is locked');
    log.mockRestore();
    done();
  });
});

describe('care team routing', () => {
  it('routes to the assigned doctor even when several doctors exist', () => {
    const { tasks, auth, careTeam, doctor, desk, open, done } = setup(2);
    const encounter = createEncounter('SYN-IPD-001', 'inpatient');
    expect(runClaimWorkflow(snapshot(encounter), desk, { auth, tasks, careTeam }).status).toBe('choose_recipient');
    careTeam.assign('SYN-IPD-001', 'doctor', { id: doctor.id, name: doctor.name }, desk);
    expect(runClaimWorkflow(snapshot(encounter), desk, { auth, tasks, careTeam })).toMatchObject({ status: 'sent', recipientName: 'Dr Meera' });
    expect(open(doctor)).toHaveLength(1);
    done();
  });

  it('does not fall back to another person when the assigned account is disabled', () => {
    const { tasks, auth, careTeam, doctor, desk, done } = setup();
    careTeam.assign('SYN-IPD-001', 'doctor', { id: doctor.id, name: doctor.name }, desk);
    auth.createUser({ username: 'dr.other', name: 'Dr Other', role: 'doctor', password, mustChangePassword: false });
    auth.updateUser(doctor.id, { disabled: true });
    // Dr Other is now the only active doctor, but the case is assigned: Pakka does not quietly pick someone else.
    expect(runClaimWorkflow(snapshot(createEncounter('SYN-IPD-001', 'inpatient')), desk, { auth, tasks, careTeam }).status).toBe('choose_recipient');
    done();
  });

  it('moves open automatic tasks to a newly assigned doctor, and the new doctor acknowledges again', () => {
    const { tasks, auth, careTeam, doctor, desk, open, done } = setup();
    runClaimWorkflow(snapshot(createEncounter('SYN-IPD-001', 'inpatient')), desk, { auth, tasks, careTeam });
    const task = open(doctor)[0];
    tasks.updateStatus(task.id, 'acknowledged', doctor);
    const other = auth.createUser({ username: 'dr.ravi', name: 'Dr Ravi', role: 'doctor', password, mustChangePassword: false });
    expect(tasks.reassignOpenWorkflowTasks('workflow:SYN-IPD-001:', 'doctor', { id: other.id, name: other.name }, desk, 'Treating doctor changed')).toBe(1);
    expect(open(doctor)).toHaveLength(0);
    const moved = tasks.list(session(other), 'inbox')[0];
    expect(moved).toMatchObject({ id: task.id, status: 'sent', recipient: { name: 'Dr Ravi' } });
    expect(tasks.events(task.id, session(other)).at(-1)).toMatchObject({ type: 'reassigned' });
    done();
  });
});

describe('care team store and permissions', async () => {
  const { assignmentAllowed } = await import('../../src/server/care-team-store');
  const user = (role: 'doctor' | 'nurse' | 'desk' | 'admin', id = `${role}-1`): SessionUser => ({ kind: 'staff', id, username: id, name: id, role, mustChangePassword: false });

  it('keeps every change as history and reports the latest as the team', () => {
    const store = new CareTeamStore(':memory:');
    const nurse = user('nurse');
    expect(store.assign('SYN-IPD-001', 'doctor', { id: 'd1', name: 'Dr One' }, nurse)).toBe(true);
    expect(store.assign('SYN-IPD-001', 'doctor', { id: 'd1', name: 'Dr One' }, nurse)).toBe(false);
    store.assign('SYN-IPD-001', 'doctor', { id: 'd2', name: 'Dr Two' }, nurse);
    expect(store.current('SYN-IPD-001')).toEqual({ doctor: { id: 'd2', name: 'Dr Two' }, desk: null });
    expect(store.history('SYN-IPD-001').map(entry => entry.assignee?.name)).toEqual(['Dr Two', 'Dr One']);
    expect(store.current('SYN-IPD-002')).toEqual({ doctor: null, desk: null });
    store.close();
  });

  it('lets nurse, desk or admin set the doctor; a doctor only takes a case themselves', () => {
    expect(assignmentAllowed(user('nurse'), 'doctor', 'd1', null)).toBe(true);
    expect(assignmentAllowed(user('desk'), 'doctor', 'd1', null)).toBe(true);
    expect(assignmentAllowed(user('doctor', 'd1'), 'doctor', 'd1', null)).toBe(true);
    expect(assignmentAllowed(user('doctor', 'd1'), 'doctor', 'd2', null)).toBe(false);
  });

  it('lets a Mitra claim or release only their own desk slot; an admin assigns anyone', () => {
    expect(assignmentAllowed(user('desk', 'm1'), 'desk', 'm1', null)).toBe(true);
    expect(assignmentAllowed(user('desk', 'm1'), 'desk', 'm2', null)).toBe(false);
    expect(assignmentAllowed(user('desk', 'm1'), 'desk', null, 'm1')).toBe(true);
    expect(assignmentAllowed(user('desk', 'm1'), 'desk', null, 'm2')).toBe(false);
    expect(assignmentAllowed(user('nurse'), 'desk', 'm1', null)).toBe(false);
    expect(assignmentAllowed(user('admin'), 'desk', 'm2', 'm1')).toBe(true);
  });
});
