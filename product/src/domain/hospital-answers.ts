import info from '../../seed/hospital-info.json';

export interface HospitalAnswer {
  kind: 'found' | 'unknown';
  text: string;
  sourceId: string | null;
  sourceVersion: string | null;
}

const fallback = 'I do not have that information. Please ask the help desk at Demo Counter 1.';

function normalized(value: string): string {
  return ` ${value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ')} `;
}

export function answerHospitalQuestion(question: string): HospitalAnswer {
  if (question.length > 300 || /\b(dose|take|tablet|medicine side effect|prescription|diagnos|treat|eligible|approved)\b/i.test(question)) {
    return { kind: 'unknown', text: fallback, sourceId: null, sourceVersion: null };
  }
  const input = normalized(question);
  const matches = info.entries.filter(entry => entry.triggers.some(trigger => input.includes(normalized(trigger))));
  if (matches.length !== 1) return { kind: 'unknown', text: fallback, sourceId: null, sourceVersion: null };
  const entry = matches[0];
  return { kind: 'found', text: entry.answer, sourceId: entry.id, sourceVersion: info.version };
}
