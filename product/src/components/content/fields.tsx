'use client';

import { useState } from 'react';
import type { LanguageInfo } from '@/lib/client/api';
import { withText, type Issue, type LocalText } from '@/lib/client/content-api';

/** Messages for one field: those whose path is `path` or starts with `path.`. */
export function issuesAt(issues: Issue[], path: string): Issue[] {
  return issues.filter(issue => issue.path === path || issue.path.startsWith(`${path}.`));
}

export function Issues({ errors, warnings }: { errors: Issue[]; warnings: Issue[] }) {
  if (!errors.length && !warnings.length) return null;
  return <ul className="field-issues">
    {errors.map(issue => <li key={`e-${issue.path}-${issue.message}`} className="issue error">{issue.message}</li>)}
    {warnings.map(issue => <li key={`w-${issue.path}-${issue.message}`} className="issue warning">{issue.message}</li>)}
  </ul>;
}

/** A translatable text: one tab per language, the text, and whether a fluent reader has reviewed it. */
export function LocalTextField({ label, value, languages, onChange, path, errors, warnings, multiline = false }: {
  label: string; value: LocalText; languages: LanguageInfo[]; onChange: (next: LocalText) => void;
  path: string; errors: Issue[]; warnings: Issue[]; multiline?: boolean;
}) {
  const [active, setActive] = useState(languages[0]?.code ?? 'en');
  const entry = value[active] ?? null;
  const id = `field-${path.replace(/\./g, '-')}-${active}`;
  const fieldErrors = issuesAt(errors, path), fieldWarnings = issuesAt(warnings, path);
  return <fieldset className={`local-text${fieldErrors.length ? ' has-error' : ''}`}>
    <legend>{label}</legend>
    <div className="lang-tabs" role="tablist" aria-label={`${label}: language`}>
      {languages.map(language => {
        const item = value[language.code];
        const mark = !item ? '·' : item.status === 'reviewed' ? '✓' : '✎';
        return <button key={language.code} type="button" role="tab" aria-selected={active === language.code}
          className={active === language.code ? 'lang-tab on' : 'lang-tab'} onClick={() => setActive(language.code)}
          title={!item ? 'Not written yet' : item.status === 'reviewed' ? 'Reviewed' : 'Draft'}>
          <span lang={language.bcp47}>{language.nativeName}</span> <span aria-hidden="true">{mark}</span>
        </button>;
      })}
    </div>
    <label htmlFor={id} className="visually-hidden">{label} ({active})</label>
    {multiline
      ? <textarea id={id} rows={3} value={entry?.text ?? ''} lang={languages.find(l => l.code === active)?.bcp47}
          onChange={event => onChange(withText(value, active, event.target.value))} placeholder={active === 'en' ? 'Required' : 'Optional: patients see English if empty'} />
      : <input id={id} type="text" value={entry?.text ?? ''} lang={languages.find(l => l.code === active)?.bcp47}
          onChange={event => onChange(withText(value, active, event.target.value))} placeholder={active === 'en' ? 'Required' : 'Optional: patients see English if empty'} />}
    {entry && <div className="review-row">
      <label title="A new or changed text is saved as a draft first; mark it reviewed in a later save."><input type="checkbox" checked={entry.status === 'reviewed'}
        onChange={event => onChange({ ...value, [active]: { ...entry, status: event.target.checked ? 'reviewed' : 'draft', reviewedBy: event.target.checked ? entry.reviewedBy : null } })} />
        {' '}Reviewed by a fluent reader</label>
      {entry.status === 'reviewed' && <label>Reviewed by <input type="text" maxLength={80} value={entry.reviewedBy ?? ''}
        onChange={event => onChange({ ...value, [active]: { ...entry, reviewedBy: event.target.value || null } })} placeholder="Name or role" /></label>}
    </div>}
    <Issues errors={fieldErrors} warnings={fieldWarnings} />
  </fieldset>;
}

/** A comma-separated list of phrases per language (keywords, Ask questions). */
export function PhraseListField({ label, value, languages, onChange, path, errors, warnings, hint }: {
  label: string; value: Record<string, string[]>; languages: LanguageInfo[]; onChange: (next: Record<string, string[]>) => void;
  path: string; errors: Issue[]; warnings: Issue[]; hint?: string;
}) {
  return <fieldset className="phrase-list">
    <legend>{label}</legend>
    {hint && <p className="hint">{hint}</p>}
    {languages.map(language => {
      const id = `field-${path.replace(/\./g, '-')}-${language.code}`;
      return <div key={language.code} className="phrase-row">
        <label htmlFor={id} lang={language.bcp47}>{language.nativeName}</label>
        <input id={id} type="text" lang={language.bcp47} value={(value[language.code] ?? []).join(', ')}
          onChange={event => onChange({ ...value, [language.code]: event.target.value.split(',').map(phrase => phrase.trim()).filter(Boolean) })}
          placeholder="Separate phrases with commas" />
      </div>;
    })}
    <Issues errors={issuesAt(errors, path)} warnings={issuesAt(warnings, path)} />
  </fieldset>;
}

export function NumberField({ label, value, min, max, onChange, path, errors }: {
  label: string; value: number; min: number; max: number; onChange: (next: number) => void; path: string; errors: Issue[];
}) {
  return <label className="number-field">{label}
    <input type="number" min={min} max={max} step={1} value={Number.isFinite(value) ? value : ''}
      onChange={event => onChange(event.target.value === '' ? NaN : Math.round(Number(event.target.value)))} />
    <Issues errors={issuesAt(errors, path)} warnings={[]} />
  </label>;
}
