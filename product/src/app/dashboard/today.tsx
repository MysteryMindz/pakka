'use client';

// The "Today" board: progress tiles (done of total), what needs you now, then each list of remaining work. Refreshes on
// the live topics that change it (queue, alerts, worklist, tasks), and every minute for reminders falling due.
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { useLive } from '@/lib/client/use-live';
import type { Dashboard, Tone } from '@/server/dashboard';

const TONE_LABEL: Record<Tone, string> = { urgent: 'Needs you now', todo: 'To do', done: 'Done', info: '' };

export default function TodayBoard() {
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    const response = await fetch('/api/dashboard', { cache: 'no-store' }).catch(() => null);
    if (!response?.ok) { setError('Could not load today’s work. It will try again.'); return; }
    setError(''); setData(await response.json() as Dashboard);
  }, []);
  useEffect(() => { void load(); const timer = setInterval(() => void load(), 60_000); return () => clearInterval(timer); }, [load]);
  useLive(['queue', 'alerts', 'worklist', 'tasks'], () => void load());

  if (!data) return <p role="status">{error || 'Loading today…'}</p>;
  const remaining = data.sections.reduce((sum, section) => sum + section.rows.filter(row => row.tone === 'todo' || row.tone === 'urgent').length, 0);

  return <div className="today">
    {error && <p className="hint" role="status">{error}</p>}
    <p className="today-summary" role="status">
      {data.now.length ? <strong className="today-urgent">⚠ {data.now.length} need{data.now.length === 1 ? 's' : ''} you now</strong> : <strong className="today-ok">✓ Nothing urgent</strong>}
      <span> · {remaining} item{remaining === 1 ? '' : 's'} still to do · {new Date(`${data.day}T12:00:00`).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}</span>
    </p>

    <div className="today-tiles">{data.tiles.map(tile => <Link key={tile.label} href={tile.href} className={`today-tile is-${tile.tone}`}>
      <span className="today-tile-value">{tile.done === null ? tile.total : <>{tile.done}<small> / {tile.total}</small></>}</span>
      <span className="today-tile-label">{tile.label}</span>
      {tile.done !== null && tile.total > 0 && <span className="today-bar" aria-hidden="true"><i style={{ width: `${Math.round((tile.done / tile.total) * 100)}%` }} /></span>}
      {tile.note && <span className="today-tile-note">{tile.note}</span>}
    </Link>)}</div>

    {data.now.length > 0 && <section className="today-now" aria-label="Needs you now">
      <h2>Needs you now</h2>
      <ul>{data.now.map((row, index) => <li key={index}><Link href={row.href}><strong>{row.text}</strong>{row.detail && <span>{row.detail}</span>}</Link></li>)}</ul>
    </section>}

    <div className="today-sections">{data.sections.map(section => <section key={section.title} className="today-section">
      <h2>{section.title} <span className="today-count">{section.rows.length}</span></h2>
      {!section.rows.length ? <p className="today-empty">✓ {section.empty}</p>
        : <ul>{section.rows.map((row, index) => <li key={index} className={`is-${row.tone}`}>
          <Link href={row.href}>
            <span className="today-row-text">{row.text}</span>
            {row.detail && <span className="today-row-detail">{row.detail}</span>}
          </Link>
          {TONE_LABEL[row.tone] && <span className="today-chip">{TONE_LABEL[row.tone]}</span>}
        </li>)}</ul>}
    </section>)}</div>
  </div>;
}
