'use client';

// Assisted intake (intake contract I1): on a staff-assisted registration, who is answering the questions. If a
// relative or caregiver answers, they accept the consent on the patient's behalf, and the record says so. Who
// helped (the signed-in desk, nurse or admin) comes from the login, never from this form.

export type Relation = 'spouse' | 'parent' | 'child' | 'sibling' | 'other_relative' | 'friend' | 'caregiver' | 'other';
export const relations: Relation[] = ['spouse', 'parent', 'child', 'sibling', 'other_relative', 'friend', 'caregiver', 'other'];
const relationEnglish: Record<Relation, string> = {
  spouse: 'Husband or wife', parent: 'Mother or father', child: 'Son or daughter', sibling: 'Brother or sister',
  other_relative: 'Other relative', friend: 'Friend', caregiver: 'Caregiver', other: 'Other',
};
export type Assistance = { answeredBy: 'patient' } | { answeredBy: 'representative'; representative: { name: string; relation: Relation } };

export function assistanceReady(value: Assistance): boolean {
  return value.answeredBy === 'patient' || (/^[\p{L}\p{M} .'-]{2,80}$/u.test(value.representative.name.trim()) && relations.includes(value.representative.relation));
}

export default function AssistedIntake({ value, onChange, ui, helper }: {
  value: Assistance; onChange: (next: Assistance) => void; ui: Record<string, string>; helper: string;
}) {
  const t = (key: string, fallback: string) => ui[key] ?? fallback;
  const rep = value.answeredBy === 'representative' ? value.representative : { name: '', relation: 'child' as Relation };
  return <section className="panel assisted" aria-label="Who is answering">
    <h2>{t('whoAnswering', 'Who is answering the questions?')}</h2>
    <p className="hint">Registering with help from {helper}. The record will say who helped and who answered.</p>
    <div className="choice-row" role="radiogroup" aria-label={t('whoAnswering', 'Who is answering the questions?')}>
      <label className={value.answeredBy === 'patient' ? 'choice on' : 'choice'}>
        <input type="radio" name="answered-by" checked={value.answeredBy === 'patient'} onChange={() => onChange({ answeredBy: 'patient' })} />
        {t('answerPatient', 'The patient')}
      </label>
      <label className={value.answeredBy === 'representative' ? 'choice on' : 'choice'}>
        <input type="radio" name="answered-by" checked={value.answeredBy === 'representative'} onChange={() => onChange({ answeredBy: 'representative', representative: rep })} />
        {t('answerSomeoneElse', 'Someone on the patient’s behalf')}
      </label>
    </div>
    {value.answeredBy === 'representative' && <div className="number-row">
      <label className="number-field">{t('representativeName', 'Their name')}
        <input type="text" maxLength={80} value={value.representative.name}
          onChange={event => onChange({ answeredBy: 'representative', representative: { ...value.representative, name: event.target.value } })} />
      </label>
      <label className="number-field">{t('representativeRelation', 'Relation to the patient')}
        <select value={value.representative.relation} onChange={event => onChange({ answeredBy: 'representative', representative: { ...value.representative, relation: event.target.value as Relation } })}>
          {relations.map(relation => <option key={relation} value={relation}>{t(`relation.${relation}`, relationEnglish[relation])}</option>)}
        </select>
      </label>
    </div>}
    {value.answeredBy === 'representative' && <p className="hint">{t('representativeConsent', 'They will accept the consent on the patient’s behalf.')}</p>}
  </section>;
}
