'use client';

// Patient history in tabs. Which tabs appear follows the reader's role (the server already trimmed the data):
// staff see the timeline, visits, vitals (clinical roles), care plans, tasks and documents, and records consents;
// a patient sees their visits, care plans and consents. Each visit links to its own screen.
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useStaffUser } from '@/components/StaffGate';
import { useLive } from '@/lib/client/use-live';
import type { PatientHistory } from '@/server/patient-history';

type Tab = 'timeline' | 'visits' | 'vitals' | 'plans' | 'work' | 'consents';
const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
const day = (value: string | null) => value ? new Date(`${value}T12:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Date not recorded';
const ICON: Record<string, string> = { visit: '🏥', vitals: '🩺', alert: '⚠️', plan: '📋', form: '📝', task: '📨', document: '📎', consent: '🔐', record: '📄' };

export default function HistoryTabs({ visitId }: { visitId: string }) {
  const me = useStaffUser();
  const [data, setData] = useState<PatientHistory | null>(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<Tab>('timeline');
  const load = async () => {
    const response = await fetch(`/api/visits/${encodeURIComponent(visitId)}/history`, { cache: 'no-store' }).catch(() => null);
    if (!response?.ok) { setError('Could not load the history.'); return; }
    setError(''); setData(await response.json() as PatientHistory);
  };
  useEffect(() => { void load(); }, [visitId]); // eslint-disable-line react-hooks/exhaustive-deps
  useLive([`visit:${visitId}`], () => void load());

  const tabs = useMemo(() => {
    if (!data) return [] as [Tab, string][];
    const list: [Tab, string][] = [];
    if (data.scope !== 'patient') list.push(['timeline', 'Timeline']);
    list.push(['visits', `Visits (${data.visits.length})`]);
    if (data.scope === 'clinical') list.push(['vitals', 'Vitals']);
    list.push(['plans', 'Care plans']);
    if (data.scope !== 'patient') list.push(['work', 'Tasks and documents']);
    list.push(['consents', 'Records consent']);
    return list;
  }, [data]);
  useEffect(() => { if (data?.scope === 'patient' && tab === 'timeline') setTab('visits'); }, [data, tab]);

  if (error) return <p className="error" role="alert">{error}</p>;
  if (!data) return <p role="status">Loading the history…</p>;
  const open = (id: string) => me?.role === 'patient' ? `/patient/${encodeURIComponent(id)}` : me?.role === 'desk' ? (id.includes('IPD') ? `/desk/${encodeURIComponent(id)}` : '/nurse')
    : me?.role === 'nurse' ? `/nurse/visit/${encodeURIComponent(id)}` : `/doctor/${encodeURIComponent(id)}`;
  const token = (id: string) => data.visits.find(item => item.encounterId === id)?.token ?? id.replace(/^SYN-/, '');

  return <div className="history">
    <section className="history-patient">
      <div><strong>{data.patient.name ?? 'Patient'}</strong>{data.patient.original && <span className="said-original"> · {data.patient.original}</span>}</div>
      <div className="hint">{[data.patient.age && `${data.patient.age} years`, data.patient.sex, data.patient.abha && `ABHA ${data.patient.abha}`, `${data.visits.length} visit${data.visits.length === 1 ? '' : 's'} here`].filter(Boolean).join(' · ')}</div>
      <p className="hint">{data.notice}</p>
    </section>

    <div className="history-tabs" role="tablist" aria-label="History">
      {tabs.map(([key, label]) => <button key={key} type="button" role="tab" aria-selected={tab === key} aria-controls={`history-${key}`} id={`tab-${key}`} onClick={() => setTab(key)}>{label}</button>)}
    </div>

    <section id={`history-${tab}`} role="tabpanel" aria-labelledby={`tab-${tab}`} className="history-panel">
      {tab === 'timeline' && (!data.timeline.length ? <p className="hint">Nothing recorded yet.</p> : <ol className="history-timeline">
        {data.timeline.map((item, index) => <li key={index} className={item.urgent ? 'is-urgent' : ''}>
          <span className="history-icon" aria-hidden="true">{ICON[item.kind] ?? '•'}</span>
          <div><p><strong>{item.text}</strong> <span className="hint">· {token(item.visitId)} · {when(item.at)}{item.by ? ` · ${item.by}` : ''}</span></p>{item.detail && <p className="history-detail">{item.detail}</p>}</div>
        </li>)}</ol>)}

      {tab === 'visits' && <ol className="history-visits">{data.visits.map(visit => <li key={visit.encounterId} className={visit.current ? 'is-current' : ''}>
        <div className="history-visit-head"><strong>{visit.token ?? visit.encounterId.replace(/^SYN-/, '')}</strong>
          <span>{day(visit.day)}{visit.department ? ` · ${visit.department}` : ''}</span>{visit.current && <span className="history-chip">This visit</span>}
          <Link href={open(visit.encounterId)}>Open</Link></div>
        {visit.problem && <p>{visit.problem.english ?? visit.problem.original}{visit.problem.english && visit.problem.english !== visit.problem.original && <span className="said-original"> (said: {visit.problem.original})</span>}</p>}
        <p className="hint">Care plan: {visit.plan.status === 'published' ? `${visit.plan.lines.length} item${visit.plan.lines.length === 1 ? '' : 's'} published` : visit.plan.status === 'changed' ? 'changed after publishing' : 'none yet'}
          {visit.vitals ? ` · ${visit.vitals.length} vitals record${visit.vitals.length === 1 ? '' : 's'}` : ''}{visit.alerts?.length ? ` · ${visit.alerts.length} alert${visit.alerts.length === 1 ? '' : 's'}` : ''}
          {visit.form ? ` · admission form ${visit.form.status}` : ''}</p>
      </li>)}</ol>}

      {tab === 'vitals' && <div className="history-table-wrap"><table className="history-table"><thead><tr><th>When</th><th>Visit</th><th>Readings</th></tr></thead>
        <tbody>{data.visits.flatMap(visit => (visit.vitals ?? []).map(record => ({ ...record, token: visit.token ?? visit.encounterId }))).sort((a, b) => b.at.localeCompare(a.at)).map((record, index) =>
          <tr key={index} className={record.urgent ? 'is-urgent' : ''}><td>{when(record.at)}</td><td>{record.token}</td><td>{record.text}{record.urgent ? ' · urgent' : ''}</td></tr>)}</tbody></table>
        {!data.visits.some(visit => visit.vitals?.length) && <p className="hint">No vitals recorded in any visit.</p>}</div>}

      {tab === 'plans' && <div className="history-plans">{data.visits.map(visit => <article key={visit.encounterId}>
        <h3>{visit.token ?? visit.encounterId} · {day(visit.day)}</h3>
        {visit.plan.status === 'published' ? <ol>{visit.plan.lines.map(line => <li key={line}>{line}</li>)}</ol>
          : <p className="hint">{visit.plan.status === 'changed' ? 'The plan changed after it was published; the new version is not published yet.' : 'No care plan published for this visit.'}</p>}
      </article>)}</div>}

      {tab === 'work' && <div className="history-plans">{data.visits.map(visit => <article key={visit.encounterId}>
        <h3>{visit.token ?? visit.encounterId} · {day(visit.day)}</h3>
        {visit.form && <p>📝 Admission form: {visit.form.status}{visit.form.consent ? ` · consent ${visit.form.consent}` : ''}</p>}
        <p>📎 Documents: {visit.documents?.length ? visit.documents.map(doc => `${doc.name}${doc.reviewed ? ' (reviewed)' : ' (not reviewed)'}`).join(', ') : 'none'}</p>
        {visit.tasks?.length ? <ul>{visit.tasks.map((task, index) => <li key={index}>📨 {task.title} <span className="hint">· {task.from} → {task.to} · {task.status} · {when(task.at)}</span></li>)}</ul> : <p className="hint">No tasks about this visit.</p>}
      </article>)}</div>}

      {tab === 'consents' && (!data.consents.length ? <p className="hint">No one has asked for records from other hospitals.</p> : <ul className="history-consents">
        {data.consents.map((consent, index) => <li key={index}><strong>{consent.who}</strong> asked for {consent.types} · <span className="history-chip">{consent.status}</span> · {when(consent.at)}{consent.until ? ` · until ${when(consent.until)}` : ''}</li>)}
      </ul>)}
    </section>
  </div>;
}
