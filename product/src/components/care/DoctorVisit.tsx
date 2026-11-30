'use client';

import { useEffect, useState } from 'react';
import BridgePanel from '@/components/care/BridgePanel';
import DoctorCarePlan from '@/components/care/DoctorCarePlan';
import { getLanguages, type LanguageInfo } from '@/lib/client/api';
import { useStaffUser } from '@/components/StaffGate';

const english: LanguageInfo = { code: 'en', bcp47: 'en-IN', name: 'English', nativeName: 'English', script: 'Latin', status: 'reviewed', reviewedBy: null, speech: { serverStt: false, serverTts: false } };

/** The doctor's visit screen: care plan dictation plus the conversation bridge. The doctor works in English. */
export default function DoctorVisit({ visitId }: { visitId: string }) {
  const readOnly = useStaffUser()?.role !== 'doctor';
  const [languages, setLanguages] = useState<LanguageInfo[]>([english]);
  useEffect(() => { getLanguages().then(result => setLanguages(result.languages)).catch(() => undefined); }, []);
  const infoFor = (code: string) => languages.find(language => language.code === code) ?? null;
  return <>
    <DoctorCarePlan visitId={visitId} />
    {/* id="talk": the doctor visit page's "On this page" list jumps here. */}
    <div id="talk" className="visit-anchor">
      <BridgePanel visitId={visitId} role="doctor" readOnly={readOnly} language={infoFor('en') ?? english} title="Talking with the patient" infoFor={infoFor}
        labels={{ speak: 'Speak', stop: 'Stop', listening: 'Listening…', micUnavailable: 'Microphone is unavailable. Please type or use Wispr Flow.',
          notHeard: 'Sorry, please say that again.', typeHere: 'Your words to the patient', send: 'Send', draftBadge: 'Draft translation', doctorOwnWords: 'untranslated' }} />
    </div>
  </>;
}
