'use client';

import { useCallback, useEffect, useState } from 'react';
import type { CareQuestion } from '@/server/store';
import { useLive } from '@/lib/client/use-live';

export default function DoctorCareQuestions({ encounterId }: { encounterId: string }) {
  const [questions, setQuestions] = useState<CareQuestion[]>([]);
  const [error, setError] = useState('');
  const refresh = useCallback(async () => {
    const response = await fetch(`/api/visits/${encodeURIComponent(encounterId)}/care-questions`, { cache: 'no-store' });
    if (!response.ok) throw new Error('Questions could not load');
    setQuestions(await response.json() as CareQuestion[]);
    setError('');
  }, [encounterId]);
  useEffect(() => {
    refresh().catch(() => setError('Questions could not load. Refresh the page.'));
    const timer = window.setInterval(() => refresh().catch(() => {}), 30_000); // safety net
    return () => window.clearInterval(timer);
  }, [refresh]);
  useLive([`visit:${encounterId}`], () => { refresh().catch(() => undefined); });
  return <section className="panel" aria-label="Patient questions for doctor">
    <h2>Questions saved by the patient</h2>
    <p className="hint">The patient asked these in their own words, and the published plan did not answer them (or they were not in English). Answer them with the patient; Pakka does not draft medical answers.</p>
    {error && <p role="status">{error}</p>}
    {questions.length ? <ul>{questions.map(question => <li key={question.id}>“{question.exactText}”</li>)}</ul>
      : <p>No questions have been saved.</p>}
  </section>;
}
