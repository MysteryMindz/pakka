'use client';

import type { LanguageCode, LanguageInfo } from '@/lib/client/api';

interface Props {
  languages: LanguageInfo[];
  value: LanguageCode | null;
  onChange: (code: LanguageCode) => void;
  label: string;
  draftLabel: string;
  disabled?: boolean;
}

/** One large button per language: native name first, English name under it, and a badge for draft packs. */
export default function LanguagePicker({ languages, value, onChange, label, draftLabel, disabled }: Props) {
  return <div className="language-picker" role="radiogroup" aria-label={label}>
    {languages.map(language => {
      const selected = language.code === value;
      return <button key={language.code} type="button" role="radio" aria-checked={selected}
        className={selected ? 'language-option selected' : 'language-option'} disabled={disabled}
        lang={language.bcp47} onClick={() => { if (!selected) onChange(language.code); }}>
        <span className="language-native">{language.nativeName}</span>
        {language.nativeName !== language.name && <span className="language-english" lang="en">{language.name}</span>}
        {language.status === 'draft' && <span className="draft-badge" title={draftLabel}>{draftLabel}</span>}
      </button>;
    })}
  </div>;
}
