'use client';

// The patient's side of the SIMULATED health exchange: a doctor asks to see their records from other hospitals, and
// the patient answers by voice ("haan", "yes", "சரி" / "nahi", "no", "வேண்டாம்") or by tapping, in their language.
// What they allowed is listed, and they can withdraw it at any time.
import { useCallback, useEffect, useState } from 'react';
import MicButton from '@/components/MicButton';
import { useStaffUser } from '@/components/StaffGate';
import { consentQuestion, type RecordType } from '@/domain/abha';
import { spokenConfirmation } from '@/domain/spoken';
import { speak, unlockAudio } from '@/lib/client/speak';
import { useLanguage } from '@/lib/client/use-language';

interface Consent { id: string; requester: { name: string; role: string }; types: RecordType[]; hours: number; status: string; expiresAt: string | null }

const T: Record<string, { title: string; yes: string; no: string; listen: string; allowed: (who: string, until: string) => string; withdraw: string; unclear: string; abha: string }> = {
  en: { title: 'Your health records', yes: 'Yes, allow', no: 'No', listen: 'Listen', allowed: (who, until) => `${who} can see your records until ${until}.`, withdraw: 'Withdraw', unclear: 'Please say yes or no.', abha: 'Your ABHA' },
  hi: { title: 'आपके स्वास्थ्य रिकॉर्ड', yes: 'हाँ, अनुमति दें', no: 'नहीं', listen: 'सुनें', allowed: (who, until) => `${who} ${until} तक आपके रिकॉर्ड देख सकते हैं।`, withdraw: 'अनुमति वापस लें', unclear: 'कृपया हाँ या नहीं कहिए।', abha: 'आपका ABHA' },
  ta: { title: 'உங்கள் உடல்நலப் பதிவுகள்', yes: 'ஆம், அனுமதி', no: 'இல்லை', listen: 'கேளுங்கள்', allowed: (who, until) => `${who} ${until} வரை உங்கள் பதிவுகளைப் பார்க்கலாம்.`, withdraw: 'அனுமதியைத் திரும்பப் பெறு', unclear: 'ஆம் அல்லது இல்லை என்று சொல்லுங்கள்.', abha: 'உங்கள் ABHA' },
};

export default function PatientConsents({ visitId }: { visitId: string }) {
  const me = useStaffUser();
  const { info } = useLanguage();
  const [state, setState] = useState<{ link: { masked: string } | null; consents: Consent[] } | null>(null);
  const [message, setMessage] = useState('');
  const [listenToken, setListenToken] = useState(0);
  const url = `/api/visits/${encodeURIComponent(visitId)}/abha`;
  const t = T[info?.code ?? 'en'] ?? T.en;

  const load = useCallback(async () => {
    const response = await fetch(url, { cache: 'no-store' }).catch(() => null);
    if (response?.ok) setState(await response.json());
  }, [url]);
  useEffect(() => { void load(); const timer = setInterval(() => void load(), 15_000); return () => clearInterval(timer); }, [load]);

  async function post(body: Record<string, unknown>) {
    const response = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const result = await response.json().catch(() => ({})) as { error?: string };
    setMessage(response.ok ? '' : result.error ?? 'That did not work.');
    await load();
  }
  async function ask(consent: Consent) {
    if (!info) return;
    unlockAudio();
    const result = await speak(consentQuestion(info.code, consent.requester.name, consent.hours, consent.types), info);
    if (result === 'server' || result === 'browser') setListenToken(value => value + 1);
  }
  function heard(consent: Consent, words: string) {
    const answer = spokenConfirmation(words);
    if (!answer) { setMessage(t.unclear); return; }
    void post({ action: 'decide', consentId: consent.id, decision: answer === 'yes' ? 'grant' : 'deny', words });
  }

  if (me?.role !== 'patient' || !state || (!state.link && !state.consents.length)) return null;
  const waiting = state.consents.filter(item => item.status === 'requested');
  const allowed = state.consents.filter(item => item.status === 'granted');
  if (!waiting.length && !allowed.length && !state.link) return null;

  return <section className="panel patient-consents" aria-label={t.title} lang={info?.bcp47}>
    <h2>🔐 {t.title}</h2>
    {state.link && <p className="hint">{t.abha}: {state.link.masked} · simulated</p>}
    {waiting.map(consent => <div className="patient-consent-ask" key={consent.id}>
      <p>{consentQuestion(info?.code ?? 'en', consent.requester.name, consent.hours, consent.types)}</p>
      <div className="patient-consent-buttons">
        <button type="button" className="secondary-button" onClick={() => void ask(consent)}>🔊 {t.listen}</button>
        {info && <MicButton language={info} listenToken={listenToken} onTranscript={words => heard(consent, words)} onUnavailable={note => setMessage(note)} onNotice={note => setMessage(note)}
          labels={{ speak: '🎙', stop: '■', listening: '…', micUnavailable: t.unclear, notHeard: t.unclear }} />}
        <button type="button" className="accent-button" onClick={() => void post({ action: 'decide', consentId: consent.id, decision: 'grant' })}>{t.yes}</button>
        <button type="button" className="secondary-button" onClick={() => void post({ action: 'decide', consentId: consent.id, decision: 'deny' })}>{t.no}</button>
      </div>
    </div>)}
    {allowed.map(consent => <p className="patient-consent-allowed" key={consent.id}>
      ✓ {t.allowed(consent.requester.name, consent.expiresAt ? new Date(consent.expiresAt).toLocaleString(info?.bcp47 ?? 'en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '')}
      <button type="button" className="secondary-button" onClick={() => void post({ action: 'revoke', consentId: consent.id })}>{t.withdraw}</button>
    </p>)}
    {message && <p role="status" className="hint">{message}</p>}
  </section>;
}
