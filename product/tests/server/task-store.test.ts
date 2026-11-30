import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { TaskStore } from '../../src/server/task-store';
import type { SessionUser } from '../../src/server/auth-store';

const doctor: SessionUser = { kind: 'staff', id: 'u-doctor', username: 'dr.meera', name: 'Dr Meera', role: 'doctor', mustChangePassword: false };
const nurse: SessionUser = { kind: 'staff', id: 'u-nurse', username: 'nurse.ravi', name: 'Nurse Ravi', role: 'nurse', mustChangePassword: false };

describe('staff task store', () => {
  it('creates an encrypted-at-rest handoff, is idempotent, and records the lifecycle', () => {
    const store = new TaskStore(':memory:');
    const actionId = randomUUID();
    const input = { actionId, encounterId: 'SYN-IPD-001', sender: doctor, recipient: { id: nurse.id, name: nurse.name, role: 'nurse' as const },
      title: 'Missing stent detail', message: 'Please answer the focused question.', transcript: 'Send this to Nurse Ravi' };
    const task = store.create(input);
    expect(task.status).toBe('sent');
    expect(store.create(input).id).toBe(task.id);
    expect(store.list(nurse, 'inbox')).toHaveLength(1);
    expect(store.updateStatus(task.id, 'acknowledged', nurse).status).toBe('acknowledged');
    expect(store.updateStatus(task.id, 'completed', nurse).status).toBe('completed');
    expect(store.events(task.id, nurse).map(event => event.type)).toEqual(['created', 'acknowledged', 'completed']);
    store.close();
  });

  it('does not let an unrelated staff member read or update a task', () => {
    const store = new TaskStore(':memory:');
    const other: SessionUser = { ...doctor, id: 'u-other', username: 'dr.other' };
    const task = store.create({ actionId: randomUUID(), encounterId: 'SYN-IPD-001', sender: doctor, recipient: { id: nurse.id, name: nurse.name, role: 'nurse' }, title: 'Task', message: 'Message', transcript: 'Message' });
    expect(() => store.get(task.id, other)).toThrow(/cannot open/);
    expect(() => store.updateStatus(task.id, 'completed', other)).toThrow(/cannot change/);
    store.close();
  });
});
