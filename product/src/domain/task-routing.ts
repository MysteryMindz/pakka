export interface TaskRecipient {
  id: string;
  username: string;
  name: string;
  role: 'doctor' | 'nurse' | 'desk' | 'admin';
}

export type TaskCommandResult =
  | { status: 'ready'; recipient: TaskRecipient; title: string; message: string; encounterId: string | null }
  | { status: 'missing_recipient'; message: string }
  | { status: 'ambiguous_recipient'; message: string; matches: TaskRecipient[] };

const clean = (value: string) => value.trim().replace(/\s+/g, ' ');
const normalized = (value: string) => clean(value).toLocaleLowerCase('en-IN');
const escaped = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const encounterPattern = /\b(?:SYN-)?(?:OPD|IPD)-[A-Za-z0-9-]+\b/i;

function messageWithoutRecipient(command: string, recipient: TaskRecipient): string {
  let message = clean(command);
  const recipientPattern = new RegExp(`\\b(?:to|for)\\s+${escaped(recipient.name)}\\b`, 'i');
  message = message.replace(recipientPattern, ' ');
  message = message.replace(new RegExp(`\\b${escaped(recipient.username)}\\b`, 'i'), ' ');
  message = message.replace(/^\s*(?:please\s+)?(?:send|assign|forward|route|share)\s+(?:this|that|the\s+request|the\s+task)?\s*/i, '');
  return clean(message).replace(/^[:,-]\s*/, '') || 'Please review the linked case and respond with the requested update.';
}

/**
 * Deterministic parsing for the voice command preview. It never picks a recipient from a role alone:
 * the spoken name or username must match one authenticated staff account, otherwise the UI asks the
 * sender to choose an exact person before anything can be sent.
 */
export function parseTaskCommand(command: string, recipients: TaskRecipient[]): TaskCommandResult {
  const text = clean(command);
  if (!text) return { status: 'missing_recipient', message: 'Say or type what should be sent, and name the employee.' };

  const nameMatches = recipients.filter(recipient => {
    const haystack = normalized(text);
    return haystack.includes(normalized(recipient.name));
  });
  const usernameMatches = recipients.filter(recipient => normalized(text).includes(normalized(recipient.username)));
  const matches = nameMatches.length ? nameMatches : usernameMatches;
  if (!matches.length) return { status: 'missing_recipient', message: 'Name the exact employee who should receive this task.' };
  if (matches.length !== 1) return { status: 'ambiguous_recipient', message: 'More than one employee matches. Choose the exact recipient.', matches };

  const recipient = matches[0];
  const message = messageWithoutRecipient(text, recipient);
  const encounterId = text.match(encounterPattern)?.[0] ?? null;
  const title = clean(message.split(/[.!?]/)[0]).slice(0, 100) || 'Staff task';
  return { status: 'ready', recipient, title, message, encounterId };
}
