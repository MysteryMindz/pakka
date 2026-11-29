'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { authRedirect, doctorVisits, type WorklistVisit } from '@/lib/client/auth-api';

const planLabel: Record<WorklistVisit['carePlan'], string> = { none: 'No plan yet', draft: 'Draft plan', published: 'Plan shared', stale: 'Changed, not re-shared' };
const statusLabel: Record<WorklistVisit['status'], string> = { waiting: 'Waiting', called: 'Called', seen: 'Seen' };

function today(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export default function Worklist() {
  const [day, setDay] = useState(today);
  const [visits, setVisits] = useState<WorklistVisit[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState('');

  const refresh = useCallback(async () => {
    try { setVisits((await doctorVisits(day)).visits); setError(null); }
    catch (caught) {
      const target = authRedirect(caught);
      if (target) window.location.assign(target);
      else setError(caught instanceof Error ? caught.message : 'Could not load the list.');
    }
  }, [day]);
  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 10_000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  const needle = filter.trim().toLowerCase();
  const shown = (visits ?? []).filter(visit => !needle || [visit.token, visit.name, visit.problem, visit.department].some(text => text.toLowerCase().includes(needle)));

  return <section className="panel" aria-label="Patients for the day">
    <div className="toolbar">
      <label>Day <input type="date" value={day} onChange={event => setDay(event.target.value || today())} /></label>
      <label>Find <input type="search" placeholder="Token, name or problem" value={filter} onChange={event => setFilter(event.target.value)} /></label>
    </div>
    {error && <p role="alert" className="turn-error">{error}</p>}
    {!visits ? <p aria-busy="true">Loading…</p> : !shown.length ? <p className="hint">No patients{needle ? ' match that search' : ' registered for this day'}.</p>
      : <table className="worklist">
        <thead><tr><th>Token</th><th>Patient</th><th>Problem</th><th>Room</th><th>Status</th><th>Care plan</th></tr></thead>
        <tbody>{shown.map(visit => <tr key={visit.encounterId} className={`visit ${visit.status}`}>
          <td><Link href={`/doctor/${encodeURIComponent(visit.encounterId)}`}><strong>{visit.token}</strong></Link></td>
          <td>{visit.name}<br /><small>{visit.age} · {visit.sex}</small></td>
          <td>{visit.problem}</td>
          <td>{visit.department}<br /><small>{visit.room}</small></td>
          <td><span className={`status ${visit.status}`}>{statusLabel[visit.status]}</span></td>
          <td><span className={`plan-tag ${visit.carePlan}`}>{planLabel[visit.carePlan]}</span></td>
        </tr>)}</tbody>
      </table>}
  </section>;
}
