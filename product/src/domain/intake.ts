// Assisted intake (B10, docs/api-contract-intake.md): who answered the registration questions and gave consent.
// A relative or caregiver may answer for a patient who cannot; the record then says so, by name and relation.

export const relations = ['spouse', 'parent', 'child', 'sibling', 'other_relative', 'friend', 'caregiver', 'other'] as const;
export type Relation = typeof relations[number];

export interface Representative { name: string; relation: Relation; }
export type Assistance = { answeredBy: 'patient'; representative: null } | { answeredBy: 'representative'; representative: Representative };

export class InvalidAssistance extends Error {
  constructor(message: string) { super(message); this.name = 'InvalidAssistance'; }
}

/** Missing means the patient answered for themself. */
export function parseAssistance(value: unknown): Assistance {
  if (value === undefined || value === null) return { answeredBy: 'patient', representative: null };
  if (typeof value !== 'object' || Array.isArray(value)) throw new InvalidAssistance('assistance must be an object.');
  const input = value as Record<string, unknown>;
  if (input.answeredBy === 'patient') {
    if (input.representative !== undefined && input.representative !== null) throw new InvalidAssistance('A patient answering for themself has no representative.');
    return { answeredBy: 'patient', representative: null };
  }
  if (input.answeredBy !== 'representative') throw new InvalidAssistance('answeredBy must be "patient" or "representative".');
  const rep = input.representative as Record<string, unknown> | null | undefined;
  const name = typeof rep?.name === 'string' ? rep.name.trim() : '';
  if (!/^[\p{L}][\p{L}\p{M} .'-]{1,79}$/u.test(name)) throw new InvalidAssistance("Give the representative's name (2 to 80 letters).");
  if (!(relations as readonly unknown[]).includes(rep?.relation)) throw new InvalidAssistance(`relation must be one of ${relations.join(', ')}.`);
  return { answeredBy: 'representative', representative: { name, relation: rep!.relation as Relation } };
}

/** Who helped at the desk (from the login, never the request) and who answered. */
export interface Intake {
  assistedBy: { name: string; role: string } | null;
  answeredBy: 'patient' | 'representative';
  representative: Representative | null;
}
