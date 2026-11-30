import { describe, expect, it } from 'vitest';
import { parseTaskCommand, type TaskRecipient } from '../../src/domain/task-routing';

const people: TaskRecipient[] = [
  { id: 'u-ravi', username: 'nurse.ravi', name: 'Nurse Ravi', role: 'nurse' },
  { id: 'u-anu', username: 'desk.anu', name: 'Desk Anu', role: 'desk' },
];

describe('staff task voice command parsing', () => {
  it('extracts the exact recipient, message, and visit without sending anything', () => {
    expect(parseTaskCommand('Send the missing stent detail for SYN-IPD-001 to Nurse Ravi', people)).toMatchObject({
      status: 'ready', recipient: people[0], encounterId: 'SYN-IPD-001', message: 'the missing stent detail for SYN-IPD-001',
    });
  });

  it('refuses to guess a recipient from a vague request', () => {
    expect(parseTaskCommand('Send this to the nurse', people)).toMatchObject({ status: 'missing_recipient' });
  });

  it('can match an authenticated username, but does not silently choose among matches', () => {
    expect(parseTaskCommand('Please send this to desk.anu', people)).toMatchObject({ status: 'ready', recipient: people[1] });
    const duplicate = [...people, { id: 'u-ravi-2', username: 'ravi.second', name: 'Nurse Ravi', role: 'nurse' as const }];
    expect(parseTaskCommand('Send it to Nurse Ravi', duplicate)).toMatchObject({ status: 'ambiguous_recipient' });
  });
});
