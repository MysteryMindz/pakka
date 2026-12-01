'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { authRedirect, doctorVisits, type WorklistVisit } from '@/lib/client/auth-api';
import { useLive } from '@/lib/client/use-live';
import { languageInfo } from '@/domain/languages';

const planLabel: Record<WorklistVisit['carePlan'], string> = { none: 'No plan yet', draft: 'Draft plan', published: 'Plan shared', stale: 'Changed, not re-shared' };
const statusLabel: Record<WorklistVisit['status'], string> = { waiting: 'Waiting', called: 'Called', seen: 'Seen' };
const vitalsLabel = { urgent: 'URGENT', outside_range: 'Outside range', normal: 'Usual range', not_checked: 'Taken (no ranges)' } as const;

function today(): string {
  // Registration and the worklist API use the hospital's India calendar day.
  // A doctor's browser can be set to another time zone (including UTC in CI).
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(new Date());
}

export default function Worklist() {
  // null = the hospital's "today", decided by the server (the response says which day), never by this computer's clock.
  const [day, setDay] = useState<string | null>(null);
  const [shownDay, setShownDay] = useState<string>(today);
  const [visits, setVisits] = useState<WorklistVisit[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState('');

  const refresh = useCallback(async () => {
    try { const result = await doctorVisits(day ?? undefined); setVisits(result.visits); setShownDay(result.day); setError(null); }
    catch (caught) {
      const target = authRedirect(caught);
      if (target) window.location.assign(target);
      else setError(caught instanceof Error ? caught.message : 'Could not load the list.');
    }
  }, [day]);
  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 30_000); // safety net
    return () => window.clearInterval(timer);
  }, [refresh]);

  useLive(['worklist'], () => void refresh());
  const needle = filter.trim().toLowerCase();
  const shown = (visits ?? []).filter(visit => !needle || [visit.token, visit.name, visit.problem, visit.department, visit.english?.name ?? '', visit.english?.problem ?? ''].some(text => text.toLowerCase().includes(needle)));

  return <section className="panel" aria-label="Patients for the day">
    <div className="toolbar">
      <label>Day <input type="date" value={day ?? shownDay} onChange={event => setDay(event.target.value || null)} /></label>
      {day !== null && <button type="button" className="secondary-button" onClick={() => setDay(null)}>Today</button>}
      <label>Find <input type="search" placeholder="Token, name or problem" value={filter} onChange={event => setFilter(event.target.value)} /></label>
    </div>
    {error && <p role="alert" className="turn-error">{error}</p>}
    {!visits ? <p aria-busy="true">Loading…</p> : !shown.length ? <p className="hint">No patients{needle ? ' match that search' : ' registered for this day'}.</p>
      : <table className="worklist">
        <thead><tr><th>Token</th><th>Patient</th><th>Problem</th><th>Room</th><th>Vitals</th><th>Status</th><th>Care plan</th></tr></thead>
        <tbody>{shown.map(visit => <tr key={visit.encounterId} className={`visit ${visit.status}`}>
          <td><Link href={`/doctor/${encodeURIComponent(visit.encounterId)}`}><strong>{visit.token}</strong></Link></td>
          {/* English first for staff; the patient's own words stay underneath (they are the record). */}
          <td><span className="staff-primary">{visit.english?.name ?? visit.name}</span>
            {visit.english?.name && visit.english.name !== visit.name && <><br /><small className="said-original" lang={visit.language ?? undefined}>{visit.name}</small></>}
            <br /><small>{visit.age} · {visit.sex}</small>{visit.intake?.answeredBy === 'representative' && <><br /><small className="hint">Answers by {visit.intake.representative?.name ?? 'a representative'}</small></>}</td>
          <td><span className="staff-primary">{visit.english?.problem ?? visit.problem}</span>
            {visit.english?.problem && <><br /><small className="said-original" lang={visit.language ?? undefined}>Said in {languageInfo[visit.language as keyof typeof languageInfo]?.name ?? visit.language}: {visit.problem}</small>
              <br /><small className="hint" title="The patient's own words above are the record">{visit.english.method === 'ai' ? 'English by AI' : visit.english.complete ? 'English from Pakka’s word list' : 'Partly translated: check the patient’s words or ask'}</small></>}
            {visit.language && !visit.english?.problem && <><br /><small className="hint">Said in {languageInfo[visit.language as keyof typeof languageInfo]?.name ?? visit.language} · ask the desk or an interpreter if you need help</small></>}</td>
          <td>{visit.department}<br /><small>{visit.room}</small></td>
          <td>{!visit.vitals ? <small className="hint">Not taken</small> : <span className={`vital-flag ${visit.vitals.flag === 'outside_range' ? 'high' : visit.vitals.flag}`}>{vitalsLabel[visit.vitals.flag]}</span>}</td>
          <td><span className={`status ${visit.status}`}>{statusLabel[visit.status]}</span></td>
          <td><span className={`plan-tag ${visit.carePlan}`}>{planLabel[visit.carePlan]}</span></td>
        </tr>)}</tbody>
      </table>}
  </section>;
}
