'use client';

// Consent before any registration field is saved (auth contract A7): what is collected, why, who sees it and
// how long it is kept, in the patient's language, readable aloud. No consent, no registration.
import type { LanguageInfo } from '@/lib/client/api';
import type { ConsentText } from '@/lib/client/auth-api';
import { speak, unlockAudio } from '@/lib/client/speak';

export default function ConsentCard({ consent, language, ui, draftLabel, onAccept, onDecline, declined, busy }: {
  consent: ConsentText;
  language: LanguageInfo;
  ui: (key: string) => string;
  draftLabel: string;
  onAccept: () => void;
  onDecline: () => void;
  declined: boolean;
  busy: boolean;
}) {
  return <section className="panel consent" aria-labelledby="consent-title" lang={language.bcp47}>
    <h2 id="consent-title">{consent.title}</h2>
    {consent.status === 'draft' && <p><span className="draft-badge">{draftLabel}</span> <span className="hint">{ui('consentDraft')}</span></p>}
    {consent.sections.map(section => <div key={section.heading} className="consent-section">
      <h3>{section.heading}</h3>
      <p>{section.text}</p>
    </div>)}
    <button type="button" className="secondary-button" onClick={() => { unlockAudio(); void speak(consent.spokenText, language); }}>🔊 {ui('hearAgain')}</button>
    {declined
      ? <p className="turn-error" role="alert">{consent.declinedText ?? ui('consentDeclined')}</p>
      : <div className="button-row">
        <button type="button" disabled={busy} onClick={() => { unlockAudio(); onAccept(); }}>{consent.acceptLabel ?? ui('consentAgree')}</button>
        <button type="button" className="ghost-button" disabled={busy} onClick={onDecline}>{consent.declineLabel ?? ui('consentDecline')}</button>
      </div>}
  </section>;
}
