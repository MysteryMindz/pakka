'use client';

import { useCallback, useEffect, useState } from 'react';
import type { SafetyAlert } from '@/server/registration-service';

export default function NurseAlerts() {
  const [alerts, setAlerts] = useState<SafetyAlert[]>([]);
  const [reviewer, setReviewer] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const refresh = useCallback(async () => {
    const response = await fetch('/api/safety-alerts', { cache: 'no-store' });
    if (!response.ok) throw new Error('Alerts could not load');
    setAlerts(await response.json() as SafetyAlert[]);
  }, []);

  useEffect(() => {
    refresh().catch(() => setMessage('Alerts could not load. Refresh this page.'));
    const timer = window.setInterval(() => refresh().catch(() => {}), 4000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  async function acknowledge(alert: SafetyAlert) {
    if (!reviewer.trim() || busy) return;
    setBusy(true); setMessage('');
    try {
      const response = await fetch(`/api/safety-alerts/${encodeURIComponent(alert.id)}/acknowledge`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ expectedRevision: alert.revision, actionId: crypto.randomUUID(), reviewer }),
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error ?? 'Acknowledgment failed');
      setMessage('Alert acknowledgment recorded in this synthetic demo.');
      await refresh();
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Acknowledgment failed'); }
    finally { setBusy(false); }
  }

  const pending = alerts.filter(alert => alert.status === 'pending');
  const acknowledged = alerts.filter(alert => alert.status === 'acknowledged');
  return <section className="panel" aria-labelledby="nurse-alerts-heading">
    <h2 id="nurse-alerts-heading">Nurse alert inbox</h2>
    <p className="hint">Synthetic keyword alerts only. No diagnosis, automatic dispatch, or authenticated nurse identity. A patient must seek staff directly even when an alert appears here.</p>
    <label htmlFor="demo-nurse-name">Demo nurse name</label>
    <input id="demo-nurse-name" type="text" value={reviewer} onChange={event => setReviewer(event.target.value)} placeholder="Fictional name for acknowledgment" />
    <p role="status">{message}</p>
    {pending.length ? <ul className="alert-list">{pending.map(alert => <li key={alert.id}>
      <strong>Needs human review</strong>
      <p>Heard: “{alert.exactText}”</p>
      <small>Received {new Date(alert.createdAt).toLocaleString()}</small>
      <button type="button" disabled={busy || !reviewer.trim()} onClick={() => acknowledge(alert)}>Acknowledge alert</button>
    </li>)}</ul> : <p>No pending synthetic alerts.</p>}
    {acknowledged.length > 0 && <div className="fact-box"><h3>Recently acknowledged</h3><ul>{acknowledged.slice(0, 3).map(alert => <li key={alert.id}>
      “{alert.exactText}” · Acknowledged by {alert.reviewedBy}
    </li>)}</ul></div>}
  </section>;
}
