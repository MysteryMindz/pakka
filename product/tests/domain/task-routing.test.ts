import { describe, expect, it } from 'vitest';
import { parseTaskCommand, visitIdIn, type TaskRecipient } from '../../src/domain/task-routing';

const people: TaskRecipient[] = [
  { id: 'u-ravi', username: 'nurse.ravi', name: 'Nurse Ravi', role: 'nurse' },
  { id: 'u-anu', username: 'desk.anu', name: 'Desk Anu', role: 'desk' },
];
// The demo logins: usernames are the role words.
const demo: TaskRecipient[] = [
  { id: 'd', username: 'doctor', name: 'Demo doctor', role: 'doctor' },
  { id: 'n', username: 'nurse', name: 'Demo nurse', role: 'nurse' },
  { id: 'k', username: 'desk', name: 'Demo Ayushman desk', role: 'desk' },
];
const others = (id: string) => demo.filter(person => person.id !== id);

describe('staff task voice command parsing', () => {
  it('extracts the exact recipient, message, and visit without sending anything', () => {
    expect(parseTaskCommand('Send the missing stent detail for SYN-IPD-001 to Nurse Ravi', people)).toMatchObject({
      status: 'ready', recipient: people[0], encounterId: 'SYN-IPD-001', message: 'The missing stent detail for SYN-IPD-001', priority: 'normal',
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

  it('fills a clean message, the case and the priority from words as speech writes them', () => {
    expect(parseTaskCommand('send the missing stent detail for IPD 001 to the nurse, urgent', others('k'))).toMatchObject({
      status: 'ready', recipient: demo[1], encounterId: 'IPD-001', priority: 'urgent', message: 'The missing stent detail for IPD 001',
    });
    expect(parseTaskCommand('Ask the doctor to confirm the stent size for SYN-IPD-001', others('n'))).toMatchObject({
      status: 'ready', recipient: demo[0], encounterId: 'SYN-IPD-001', message: 'Confirm the stent size for SYN-IPD-001',
    });
    expect(parseTaskCommand('Tell the nurse to check vitals for IPD-002', others('d'))).toMatchObject({
      status: 'ready', recipient: demo[1], encounterId: 'IPD-002', message: 'Check vitals for IPD-002',
    });
  });

  it('sends to the person the task is addressed to, not one the message mentions', () => {
    expect(parseTaskCommand("Send the doctor's answer to the nurse", others('k'))).toMatchObject({
      status: 'ready', recipient: demo[1], message: "The doctor's answer",
    });
    expect(parseTaskCommand('Send the claim desk checklist to Nurse Ravi', people)).toMatchObject({ status: 'ready', recipient: people[0] });
  });

  it('matches a first name only when no one else shares it', () => {
    const staff = [{ id: 'r', username: 'rkumar', name: 'Ravi Kumar', role: 'nurse' as const }, ...demo];
    expect(parseTaskCommand('Send the stent question to Nurse Ravi', staff)).toMatchObject({
      status: 'ready', recipient: staff[0], message: 'The stent question',
    });
  });

  it('keeps the case and priority even when the recipient still has to be chosen', () => {
    expect(parseTaskCommand('urgent: check the stent label on IPD 1', demo)).toMatchObject({
      status: 'missing_recipient', encounterId: 'IPD-001', priority: 'urgent',
    });
  });
});

describe('case ids in words', () => {
  it('reads typed and spoken forms', () => {
    expect(visitIdIn('SYN-IPD-001')).toBe('SYN-IPD-001');
    expect(visitIdIn('syn ipd 1')).toBe('SYN-IPD-001');
    expect(visitIdIn('for IPD 002 please')).toBe('IPD-002');
    expect(visitIdIn('IPD-3')).toBe('IPD-003');
    expect(visitIdIn('open case 2')).toBe('IPD-002');
    expect(visitIdIn('SYN-OPD-6db314b2-5acf-4e7d-8777-e23fffde93a3')).toBe('SYN-OPD-6db314b2-5acf-4e7d-8777-e23fffde93a3');
    expect(visitIdIn('no case here')).toBeNull();
  });
});
