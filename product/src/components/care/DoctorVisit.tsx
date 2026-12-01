'use client';

import { useEffect, useState } from 'react';
import BridgePanel from '@/components/care/BridgePanel';
import DoctorCarePlan from '@/components/care/DoctorCarePlan';
import { getLanguages, type LanguageInfo } from '@/lib/client/api';
import { useStaffUser } from '@/components/StaffGate';

const english: LanguageInfo = { code: 'en', bcp47: 'en-IN', name: 'English', nativeName: 'English', script: 'Latin', status: 'reviewed', reviewedBy: null, speech: { serverStt: false, serverTts: false } };

/** The doctor's visit screen: care plan dictation plus the conversation bridge. The doctor works in English. */
export default function DoctorVisit({ visitId, bedside = false }: { visitId: string; bedside?: boolean }) {
  const readOnly = useStaffUser()?.role !== 'doctor';
  const [languages, setLanguages] = useState<LanguageInfo[]>([english]);
  useEffect(() => { getLanguages().then(result => setLanguages(result.languages)).catch(() => undefined); }, []);
  const infoFor = (code: string) => languages.find(language => language.code === code) ?? null;
  const [patientCode, setPatientCode] = useState('hi');
  const patientInfo = infoFor(patientCode);
  const labels = { speak: 'Speak', stop: 'Stop', listening: 'Listening…', micUnavailable: 'Microphone is unavailable. Please type or use Wispr Flow.',
    notHeard: 'Sorry, please say that again.', typeHere: 'Your words to the patient', send: 'Send', draftBadge: 'Draft translation', doctorOwnWords: 'untranslated' };
  return <>
    <DoctorCarePlan visitId={visitId} />
    {/* id="talk": the doctor visit page's "On this page" list jumps here. */}
    <div id="talk" className={`visit-anchor${bedside ? ' bedside' : ''}`}>
      {bedside && <div id="bridge" className="bedside-head">
        <strong>Bedside interpreter</strong>
        <span className="hint">One device, both sides. The patient hears only translations you approve; clinical sentences (medicines, doses, numbers) are never machine-translated.</span>
        <div className="rounds-langs" role="group" aria-label="Patient’s language">
          {['hi', 'ta', 'en'].filter(code => infoFor(code)).map(code => <button key={code} type="button" aria-pressed={patientCode === code} onClick={() => setPatientCode(code)}>{infoFor(code)!.nativeName}</button>)}
        </div>
      </div>}
      <div className={bedside ? 'bedside-sides' : undefined}>
        <BridgePanel visitId={visitId} role="doctor" readOnly={readOnly} language={infoFor('en') ?? english} title={bedside ? 'Doctor (English)' : 'Talking with the patient'} infoFor={infoFor} labels={labels} />
        {bedside && patientInfo && <BridgePanel key={patientCode} visitId={visitId} role="patient" language={patientInfo} title={`Patient (${patientInfo.nativeName})`} infoFor={infoFor}
          labels={{ ...labels, typeHere: 'Patient’s words', draftBadge: 'Draft translation' }} />}
      </div>
    </div>
  </>;
}
