'use client';

import { useCallback, useEffect, useState } from 'react';
import { useStaffUser } from '@/components/StaffGate';

type Role = 'doctor' | 'desk';
type Person = { id: string; name: string };
type Permission = 'any' | 'self' | 'none';
type View = {
  team: Record<Role, Person | null>;
  history: { role: Role; assignee: Person | null; by: { name: string; role: string }; at: string }[];
  candidates: Record<Role, Person[]>;
  can: Record<Role, Permission>;
};

const title: Record<Role, string> = { doctor: 'Treating doctor', desk: 'Ayushman Mitra' };
const unassignedNote: Record<Role, string> = {
  doctor: 'No treating doctor assigned. Automatic handoffs reach a doctor only if exactly one is active; assign one so the right person gets them.',
  desk: 'No Ayushman Mitra assigned. Automatic handoffs reach the desk only if exactly one Mitra is active.',
};

/** Who this case's handoffs go to. Assigning someone never changes the clinical record or the checklist. */
export default function CareTeamPanel({ visitId }: { visitId: string }) {
  const user = useStaffUser();
  const [view, setView] = useState<View | null>(null);
  const [choice, setChoice] = useState<Record<Role, string>>({ doctor: '', desk: '' });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const base = `/api/visits/${encodeURIComponent(visitId)}/care-team`;

  const load = useCallback(async () => {
    const response = await fetch(base, { cache: 'no-store' });
    if (!response.ok) throw new Error('The care team could not load.');
    setView(await response.json() as View);
  }, [base]);
  useEffect(() => { load().catch(error => setMessage(error instanceof Error ? error.message : 'The care team could not load.')); }, [load]);

  async function assign(role: Role, userId: string | null) {
    setBusy(true); setMessage('');
    try {
      const response = await fetch(base, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ role, userId }) });
      const body = await response.json() as View & { error?: string };
      if (!response.ok) throw new Error(body.error || 'The assignment could not be saved.');
      setView(body);
      setChoice(previous => ({ ...previous, [role]: '' }));
      const person = body.team[role];
      setMessage(person ? `${person.name} is now the ${title[role].toLowerCase()} for this case. Its handoffs now go to them.` : `${title[role]} removed from this case.`);
    } catch (error) { setMessage(error instanceof Error ? error.message : 'The assignment could not be saved.'); }
    finally { setBusy(false); }
  }

  return <section className="panel care-team" aria-labelledby={`care-team-${visitId}`}>
    <h2 id={`care-team-${visitId}`}>Care team</h2>
    <p className="hint">Pakka sends this case&apos;s handoffs to these people. Assigning someone never changes the clinical record or the checklist.</p>
    {!view ? <p>Loading the care team…</p> : <div className="care-team-grid">
      {(['doctor', 'desk'] as const).map(role => {
        const current = view.team[role];
        const mine = Boolean(user && current?.id === user.id);
        const permission = view.can[role];
        return <div className="care-team-slot" key={role} data-testid={`care-team-${role}`}>
          <p className="care-team-role">{title[role]}</p>
          <p className="care-team-name">{current ? current.name : 'Not assigned'}{mine && <span className="care-team-you"> · you</span>}</p>
          {!current && <p className="hint">{unassignedNote[role]}</p>}
          {permission === 'any' && <div className="care-team-controls">
            <label htmlFor={`care-${role}-${visitId}`}>Choose {title[role].toLowerCase()}</label>
            <select id={`care-${role}-${visitId}`} value={choice[role]} onChange={event => setChoice(previous => ({ ...previous, [role]: event.target.value }))}>
              <option value="">Select a person</option>
              {view.candidates[role].map(person => <option key={person.id} value={person.id}>{person.name}</option>)}
            </select>
            <button type="button" disabled={busy || !choice[role] || choice[role] === current?.id} onClick={() => void assign(role, choice[role])}>Assign {title[role].toLowerCase()}</button>
            {current && <button type="button" className="secondary-button" disabled={busy} onClick={() => void assign(role, null)}>Remove</button>}
          </div>}
          {permission === 'self' && user && <div className="care-team-controls">
            {!mine && <button type="button" disabled={busy} onClick={() => void assign(role, user.id)}>{role === 'doctor' ? 'I am the treating doctor' : 'Assign this case to me'}</button>}
            {mine && role === 'desk' && <button type="button" className="secondary-button" disabled={busy} onClick={() => void assign(role, null)}>Release this case</button>}
          </div>}
        </div>;
      })}
    </div>}
    {view && view.history.length > 0 && <details className="care-team-history">
      <summary>Assignment history</summary>
      <ul>{view.history.map((entry, index) => <li key={index}>
        {new Date(entry.at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}: {title[entry.role]} {entry.assignee ? `set to ${entry.assignee.name}` : 'removed'} by {entry.by.name} ({entry.by.role})
      </li>)}</ul>
    </details>}
    <p className="care-team-message" aria-live="polite">{message}</p>
  </section>;
}
