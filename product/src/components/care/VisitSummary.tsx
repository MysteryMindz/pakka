'use client';

// Pre-visit summary for the doctor (summary contract S2): put together from the record only, no AI. Every line says
// where it came from; the patient's own words open on demand. Urgent and attention lines stand out.
import { useCallback, useEffect, useState } from 'react';
import { useLive } from '@/lib/client/use-live';
import { getSummary, type VisitSummary as Summary } from '@/lib/client/vitals-api';

const sourceLabel: Record<string, string> = {
  registration: 'Registration', intake: 'Who answered', vitals: 'Vitals', alert: 'Nurse alert', previous_visit: 'Earlier visit',
};

export default function VisitSummary({ visitId }: { visitId: string }) {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const refresh = useCallback(async () => {
    try { setSummary(await getSummary(visitId)); setError(null); }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'Could not load the summary.'); }
  }, [visitId]);
  useEffect(() => { void refresh(); }, [refresh]);
  useLive([`visit:${visitId}`], () => void refresh());

  if (error) return <section className="panel" aria-label="Before you see the patient"><p className="hint">{error}</p></section>;
  if (!summary) return null;
  return <section className="panel visit-summary" aria-label="Before you see the patient">
    <h2>Before you see the patient <span className="kind-tag">{summary.token} · {summary.department}</span></h2>
    <p className="hint">{summary.notice}</p>
    <ul className="summary-lines">{summary.lines.map((line, index) => <li key={index} className={`summary-line ${line.flag ?? ''}`}>
      <span className="summary-source">{sourceLabel[line.source] ?? line.source}</span>
      <span className="summary-text">{line.flag === 'urgent' && <strong>Urgent: </strong>}{line.text}</span>
      {line.exactText && <details className="summary-words"><summary>Their words</summary><span lang={summary.language}>“{line.exactText}”</span></details>}
    </li>)}</ul>
  </section>;
}
