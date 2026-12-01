'use client';

// The voice log and today's measured numbers. Stat tiles for the headline counts, one bar chart (requests per hour,
// a single series in the app's forest colour, hover for the value, a table for screen readers), and the log itself.
import { useEffect, useState } from 'react';
import type { VoiceEntry, VoiceStats } from '@/server/voice-log-store';

const LANGUAGE: Record<string, string> = { en: 'English', hi: 'हिन्दी', ta: 'தமிழ்' };
const KIND: Record<string, string> = { open: 'Open page', task: 'Task', vitals: 'Vitals', assign: 'Assignment', reminder: 'Reminder', call_next: 'Token call' };
const seconds = (ms: number | null) => ms === null ? '—' : ms < 10_000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.round(ms / 1000)} s`;
const time = (iso: string) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });

function Tile({ value, label, note }: { value: string; label: string; note?: string }) {
  return <div className="voice-tile"><p className="voice-tile-value">{value}</p><p className="voice-tile-label">{label}</p>{note && <p className="voice-tile-note">{note}</p>}</div>;
}

function Hourly({ hourly }: { hourly: number[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const first = Math.max(0, Math.min(8, hourly.findIndex(value => value > 0)));
  const hours = hourly.map((value, hour) => ({ hour, value })).slice(first === -1 ? 8 : first, 22);
  const max = Math.max(1, ...hours.map(item => item.value));
  const label = (hour: number) => `${hour % 12 || 12}${hour < 12 ? 'am' : 'pm'}`;
  return <figure className="voice-chart">
    <figcaption>Requests per hour today (India time)</figcaption>
    <div className="voice-bars" role="img" aria-label="Requests per hour; the same numbers are in the table below.">
      {hours.map(item => <div key={item.hour} className="voice-bar-slot" onMouseEnter={() => setHover(item.hour)} onMouseLeave={() => setHover(null)}
        onFocus={() => setHover(item.hour)} onBlur={() => setHover(null)} tabIndex={0}>
        <div className="voice-bar" style={{ height: `${(item.value / max) * 100}%` }} data-empty={item.value === 0 || undefined} />
        {hover === item.hour && <span className="voice-tip" role="tooltip">{label(item.hour)}: {item.value} request{item.value === 1 ? '' : 's'}</span>}
        <span className="voice-bar-label" aria-hidden="true">{item.hour % 2 === 0 ? label(item.hour) : ''}</span>
      </div>)}
    </div>
    <table className="visually-hidden"><caption>Requests per hour</caption><thead><tr><th>Hour</th><th>Requests</th></tr></thead>
      <tbody>{hours.map(item => <tr key={item.hour}><td>{label(item.hour)}</td><td>{item.value}</td></tr>)}</tbody></table>
  </figure>;
}

export default function VoiceLog() {
  const [data, setData] = useState<{ entries: VoiceEntry[]; stats: VoiceStats; scope: 'hospital' | 'mine' } | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const load = () => fetch('/api/voice-log', { cache: 'no-store' })
      .then(response => response.ok ? response.json() : Promise.reject(new Error('Could not load the voice log.')))
      .then(setData).catch((problem: Error) => setError(problem.message));
    load();
    const timer = setInterval(load, 15_000);
    return () => clearInterval(timer);
  }, []);
  if (error) return <p className="error" role="alert">{error}</p>;
  if (!data) return <p role="status">Loading…</p>;
  const { stats, entries } = data;
  const confirmed = stats.confirmed.voice + stats.confirmed.tap;
  const voiceShare = stats.requests ? Math.round((stats.byInput.voice / stats.requests) * 100) : 0;

  return <div className="voice-page">
    <p className="hint">{data.scope === 'hospital' ? 'Whole hospital (admin view).' : 'Your own requests.'} Today, {stats.day}.</p>
    <div className="voice-tiles">
      <Tile value={String(stats.requests)} label="requests today" note={stats.requests ? `${voiceShare}% spoken, ${100 - voiceShare}% typed` : undefined} />
      <Tile value={String(confirmed)} label="cards done" note={`${stats.confirmed.voice} confirmed by voice · ${stats.confirmed.tap} by tap`} />
      <Tile value={seconds(stats.medianMsToDone.voice)} label="ask → done, by voice" note="median, measured" />
      <Tile value={seconds(stats.medianMsToDone.tap)} label="ask → done, by tap" note="median, measured" />
      <Tile value={stats.requests ? `${Math.round((stats.answeredByRules / stats.requests) * 100)}%` : '—'} label="answered without AI" note="by Pakka’s own rules" />
      <Tile value={seconds(stats.medianReplyMs)} label="reply time" note="median, server" />
    </div>

    <div className="voice-split">
      <Hourly hourly={stats.hourly} />
      <div className="voice-breakdown">
        <h2>Languages</h2>
        <ul>{Object.entries(stats.byLanguage).sort((a, b) => b[1] - a[1]).map(([code, count]) => <li key={code}><span>{LANGUAGE[code] ?? code}</span><strong>{count}</strong></li>)}
          {!Object.keys(stats.byLanguage).length && <li className="hint">No requests yet.</li>}</ul>
        <h2>Done by kind</h2>
        <ul>{Object.entries(stats.byKind).sort((a, b) => b[1] - a[1]).map(([kind, count]) => <li key={kind}><span>{KIND[kind] ?? kind}</span><strong>{count}</strong></li>)}
          {!Object.keys(stats.byKind).length && <li className="hint">Nothing confirmed yet.</li>}</ul>
        {stats.failed > 0 && <p className="hint">{stats.failed} card{stats.failed === 1 ? '' : 's'} could not be done (refused by a check).</p>}
      </div>
    </div>

    <h2>Log</h2>
    {!entries.length ? <p className="hint">Nothing yet. Open the ✦ Pakka assistant (or press Alt+P) and speak a request.</p>
      : <ol className="voice-entries">{entries.map(entry => <li key={entry.id}>
        <div className="voice-entry-head">
          <span>{time(entry.at)}</span>
          {data.scope === 'hospital' && <span>{entry.user.name} ({entry.user.role})</span>}
          <span className={`voice-chip ${entry.input === 'voice' ? 'is-voice' : ''}`}>{entry.input === 'voice' ? '🎙 spoken' : '⌨ typed'}</span>
          <span className="voice-chip">{LANGUAGE[entry.language] ?? entry.language}</span>
          {entry.encounterId && <span className="voice-chip">{entry.encounterId.replace(/^SYN-/, '')}</span>}
          <span className="voice-chip">{entry.provider === 'rules' ? 'rules' : `AI: ${entry.provider}`}</span>
        </div>
        <p className="voice-heard">“{entry.heard}”</p>
        <p className="voice-reply">{entry.reply}</p>
        {entry.prepared.length > 0 && <p className="voice-outcomes">
          Prepared: {entry.prepared.map(kind => KIND[kind] ?? kind).join(', ')}.{' '}
          {entry.outcomes.length ? entry.outcomes.map((outcome, at) => <span key={at} className={outcome.ok ? 'ok' : 'bad'}>
            {outcome.ok ? '✓' : '✗'} {KIND[outcome.kind] ?? outcome.kind} {outcome.ok ? 'done' : 'refused'}, {outcome.via === 'voice' ? 'confirmed by voice' : 'tapped'}{outcome.ms !== null ? ` in ${seconds(outcome.ms)}` : ''}. </span>)
            : entry.prepared.every(kind => kind === 'open') ? null : <span className="hint">Not confirmed: nothing changed.</span>}
        </p>}
      </li>)}</ol>}
  </div>;
}
