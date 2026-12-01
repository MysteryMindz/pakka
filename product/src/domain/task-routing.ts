export interface TaskRecipient {
  id: string;
  username: string;
  name: string;
  role: 'doctor' | 'nurse' | 'desk' | 'admin';
}

/** What a spoken or typed request fills in. The recipient is set only when the words name exactly one person. */
interface TaskFill {
  /** The case the words name ("IPD 001" → "IPD-001"), or null. The server adds SYN- for synthetic cases. */
  encounterId: string | null;
  priority: 'normal' | 'urgent';
  /** The request without the routing words: what the recipient reads. */
  message: string;
  title: string;
}

export type TaskCommandResult =
  | ({ status: 'ready'; recipient: TaskRecipient } & TaskFill)
  | ({ status: 'missing_recipient'; problem: string } & TaskFill)
  | ({ status: 'ambiguous_recipient'; problem: string; matches: TaskRecipient[] } & TaskFill);

const clean = (value: string) => value.trim().replace(/\s+/g, ' ');
const escaped = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const capitalized = (value: string) => value.charAt(0).toLocaleUpperCase('en-IN') + value.slice(1);
const DEFAULT_MESSAGE = 'Please review the linked case and respond with the requested update.';

/** Role and title words: never read as a person's first name ("Desk Anu" is not named by "claim desk"). */
const TITLES = 'nurse|doctor|dr\\.?|sister|mitra|desk|admin';
const TITLE_WORDS = new Set(['nurse', 'doctor', 'dr', 'dr.', 'sister', 'mitra', 'desk', 'admin', 'demo']);
/** Capitalised words that can follow a title without being a name ("Nurse, Urgent", "the Nurse About IPD-001"). */
const NOT_A_NAME = new Set(['urgent', 'urgently', 'asap', 'about', 'for', 'to', 'the', 'please', 'now', 'today', 'regarding', 'and', 'on', 'in', 'with', 'immediately', 'also', 'that', 'this', 'ipd', 'opd', 'syn', 'case']);
const URGENT = /,?\s*\b(?:it'?s\s+|this\s+is\s+)?(?:urgent(?:ly)?|asap|as soon as possible)\b[.!]?/gi;
const SAYS_URGENT = new RegExp(URGENT.source, 'i');

/**
 * A case id as typed or as speech writes it: "SYN-IPD-001", "IPD-001", "IPD 001", "ipd 1", "SYN IPD 1", "case 2".
 * Without SYN the id comes back without it, and the server adds it for synthetic data. OPD ids are kept as typed.
 */
export function visitIdIn(text: string): string | null {
  const inpatient = text.match(/\b(SYN[\s-]*)?IPD[\s-]*0*(\d{1,3})\b/i);
  if (inpatient) return `${inpatient[1] ? 'SYN-' : ''}IPD-${inpatient[2].padStart(3, '0')}`;
  const written = text.match(/\b(?:SYN-)?(?:OPD|IPD)-[A-Za-z0-9-]+\b/i)?.[0];
  if (written) return written.replace(/^(syn-)?(opd|ipd)-/i, prefix => prefix.toUpperCase());
  const spokenCase = text.match(/\bcase\s*(?:number\s*)?0*(\d{1,3})\b/i)?.[1];
  return spokenCase ? `IPD-${spokenCase.padStart(3, '0')}` : null;
}

/** The words without the case they name ("BP 150 by 95 for IPD-002" → "BP 150 by 95"), so its digits are not read as values. */
export function withoutVisitId(text: string): string {
  return clean(text
    .replace(/\s*\b(?:for|on|of|in)?\s*\b(?:SYN[\s-]*)?(?:OPD|IPD)[\s-]*[A-Za-z0-9-]*\d[A-Za-z0-9-]*\b\s*:?/gi, ' ')
    .replace(/\s*\b(?:for|on|of|in)?\s*\bcase\s*(?:number\s*)?\d{1,3}\b\s*:?/gi, ' ')
    // A registration token is a case too ("BP 150 by 95 for GM-003").
    .replace(/\s*\b(?:for|on|of|in)?\s*\b[A-Z]{2,3}-\d{3}\b\s*:?/g, ' '))
    .replace(/\s+([,.!?])/g, '$1').replace(/^[,:\s]+|[,:\s]+$/g, '');
}

interface Mention { recipient: TaskRecipient; start: number; end: number; }

/** Where each person is named: their full name, username, or a first name no one else on the list shares. */
function mentions(text: string, recipients: TaskRecipient[]): Mention[] {
  const firstNames = recipients.map(person => person.name.split(' ')[0].toLocaleLowerCase('en-IN'));
  const found: Mention[] = [];
  recipients.forEach((recipient, index) => {
    const first = firstNames[index];
    const uniqueFirst = first.length >= 3 && !TITLE_WORDS.has(first) && firstNames.filter(name => name === first).length === 1;
    const terms = [recipient.name, recipient.username, ...(uniqueFirst ? [first] : [])];
    for (const term of terms) {
      const pattern = new RegExp(`(?<![\\p{L}\\p{N}.])${escaped(clean(term))}(?![\\p{L}\\p{N}])`, 'giu');
      for (const match of text.matchAll(pattern)) found.push({ recipient, start: match.index!, end: match.index! + match[0].length });
    }
  });
  return found;
}

const distinct = (items: Mention[]) => [...new Map(items.map(item => [item.recipient.id, item.recipient])).values()];

/** "…to the nurse", "ask Dr Meera", "tell Nurse Ravi": the person the task is for, not one the message mentions. */
const addressedBefore = new RegExp(`\\b(?:to|ask|tell|remind|ping|message)\\s+(?:(?:the|our)\\s+)?(?:(?:${TITLES})\\s+)?$`, 'i');
const routingBefore = new RegExp(`\\s*(?:\\b(?:to|for)\\s+)?(?:\\b(?:the|our)\\s+)?(?:\\b(?:${TITLES})\\s+)?$`, 'i');
const askBefore = new RegExp(`^\\s*(?:(?:can|could|would|will)\\s+you\\s+)?(?:please\\s+)?(?:ask|tell|remind|request)\\s+(?:(?:the|our)\\s+)?(?:(?:${TITLES})\\s+)?$`, 'i');

function taskMessage(text: string, mention: Mention | null): string {
  let message = text.replace(URGENT, '');
  if (mention) {
    const before = text.slice(0, mention.start);
    const after = text.slice(mention.end);
    // "Ask the doctor to confirm the stent size" → "Confirm the stent size".
    message = askBefore.test(before) ? after.replace(/^\s*,?\s*(?:to\s+)?/i, '')
      // "Send the stent detail for IPD-001 to the nurse" → "The stent detail for IPD-001".
      : `${before.replace(routingBefore, '')} ${after}`;
    message = message.replace(URGENT, '');
  }
  message = message.replace(/^\s*(?:(?:can|could|would|will)\s+you\s+)?(?:please\s+)?(?:send|forward|route|share|pass)\s+(?:on\s+)?(?:this|that|it|the\s+request|the\s+task)?\s*/i, '');
  // "Create a task for the nurse to check the label" → "Check the label".
  const created = /^\s*(?:please\s+)?(?:create|make|write|add|raise)\s+(?:(?:a|an|new)\s+)*(?:task|reminder)\b\s*(?:for|to)?\s*[:,-]?\s*(?:to\s+)?/i;
  message = message.replace(created, '');
  message = clean(message).replace(/^[:,-]\s*/, '').replace(/\s+([,.!?])/g, '$1').replace(/[,\s]+$/, '');
  return message ? capitalized(message) : DEFAULT_MESSAGE;
}

/**
 * Deterministic parsing for the voice command preview. It never picks a recipient from a role alone:
 * a spoken name or username must match one authenticated staff account. When the words name more than one
 * person, the one the task is addressed to wins ("send the doctor's answer to the nurse"); if that is still
 * unclear, the sender chooses. The case, priority and message are filled whether or not a recipient is found.
 */
export function parseTaskCommand(command: string, recipients: TaskRecipient[]): TaskCommandResult {
  const text = clean(command);
  const base = { encounterId: visitIdIn(text), priority: SAYS_URGENT.test(text) ? 'urgent' as const : 'normal' as const };
  const fill = (mention: Mention | null): TaskFill => {
    const message = text ? taskMessage(text, mention) : '';
    return { ...base, message, title: clean(message.split(/[.!?]/)[0]).slice(0, 100) || 'Staff task' };
  };
  if (!text) return { status: 'missing_recipient', problem: 'Say or type what should be sent, and name the employee.', ...fill(null) };

  // A role word right before a name is a title ("Nurse Ravi"), not the login named "nurse".
  const all = mentions(text, recipients);
  const found = all.filter(item => !(TITLE_WORDS.has(text.slice(item.start, item.end).toLocaleLowerCase('en-IN'))
    && all.some(other => other.recipient.id !== item.recipient.id && /^\s+$/.test(text.slice(item.end, other.start)))));
  const people = distinct(found);
  const addressed = found.filter(item => addressedBefore.test(text.slice(0, item.start)));
  const choice = people.length === 1 ? addressed[0] ?? found[0] : distinct(addressed).length === 1 ? addressed[0] : null;
  if (!people.length) return { status: 'missing_recipient', problem: 'Name the exact employee who should receive this task.', ...fill(null) };
  if (!choice) return { status: 'ambiguous_recipient', problem: 'More than one employee matches. Choose the exact recipient.', matches: people, ...fill(null) };
  // "to Nurse Ravi" with no Ravi on the staff list: "nurse" is a title there, not the login named "nurse". Sending it to
  // whoever that login is would be a guess, so name the mismatch and let the sender choose.
  const said = text.slice(choice.start, choice.end).toLocaleLowerCase('en-IN');
  const namedAfter = text.slice(choice.end).match(/^\s+(\p{Lu}\p{Ll}+)/u)?.[1];
  if (TITLE_WORDS.has(said) && namedAfter && !NOT_A_NAME.has(namedAfter.toLocaleLowerCase('en-IN'))
    && !choice.recipient.name.toLocaleLowerCase('en-IN').split(' ').includes(namedAfter.toLocaleLowerCase('en-IN'))) {
    return { status: 'missing_recipient', problem: `No staff member is named “${namedAfter}”. Did you mean ${choice.recipient.name}? Choose the exact recipient.`, ...fill(null) };
  }
  return { status: 'ready', recipient: choice.recipient, ...fill(choice) };
}
