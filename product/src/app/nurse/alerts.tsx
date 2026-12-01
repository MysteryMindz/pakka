'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import type { SafetyAlert } from '@/server/registration-service';
import { useLive } from '@/lib/client/use-live';
import { useStaffUser } from '@/components/StaffGate';

// Alerts raised inside a visit (for example from the hospital guide) name it; registration alerts come before a visit.
type Alert = SafetyAlert & { encounterId?: string | null; source?: 'danger_phrase' | 'vitals'; english?: { text: string; method: 'ai' | 'rules'; complete: boolean } | null };

export default function NurseAlerts() {
  const user = useStaffUser();
  const canRead = Boolean(user && ['nurse', 'doctor', 'admin'].includes(user.role));
  const canAcknowledge = Boolean(user && ['nurse', 'doctor'].includes(user.role));
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const refresh = useCallback(async () => {
    if (!canRead) return;
    const response = await fetch('/api/safety-alerts', { cache: 'no-store' });
    if (!response.ok) throw new Error('Alerts could not load');
    setAlerts(await response.json() as Alert[]);
  }, [canRead]);

  useEffect(() => {
    refresh().catch(() => setMessage('Alerts could not load. Refresh this page.'));
    const timer = window.setInterval(() => refresh().catch(() => {}), 30_000); // safety net
    return () => window.clearInterval(timer);
  }, [refresh]);
  useLive(['alerts'], () => { refresh().catch(() => undefined); }, { enabled: canRead });

  async function acknowledge(alert: Alert) {
    if (busy) return;
    setBusy(true); setMessage('');
    try {
      const response = await fetch(`/api/safety-alerts/${encodeURIComponent(alert.id)}/acknowledge`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        // The reviewer is the signed-in nurse or doctor (the server records it).
        body: JSON.stringify({ expectedRevision: alert.revision, actionId: crypto.randomUUID() }),
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error ?? 'Acknowledgment failed');
      setMessage('Acknowledged. Your name is recorded on the alert.');
      await refresh();
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Acknowledgment failed'); }
    finally { setBusy(false); }
  }

  const pending = alerts.filter(alert => alert.status === 'pending');
  const acknowledged = alerts.filter(alert => alert.status === 'acknowledged');
  if (!canRead) return <section className="panel"><h2>Clinical alerts</h2><p className="hint">A nurse or doctor reviews clinical alerts. If a patient needs urgent help, contact clinical staff directly.</p></section>;
  return <section className={`panel alerts-panel${pending.length ? ' has-alerts' : ''}`} aria-labelledby="nurse-alerts-heading">
    <h2 id="nurse-alerts-heading">Nurse alert inbox</h2>
    <p className="hint">Raised when a patient says a danger phrase (a limited phrase check, not a diagnosis, and no automatic dispatch). A patient must still go to staff directly. Go to the patient first, then acknowledge.</p>
    <p role="status">{message}</p>
    {pending.length ? <ul className="alert-list">{pending.map(alert => <li key={alert.id}>
      <strong>{alert.source === 'vitals' ? 'Urgent vitals: tell the doctor now' : 'Danger phrase: needs human review'}</strong>
      <p>Heard: “{alert.exactText}”</p>
      {alert.english && <p className="hint">In English{alert.english.method === 'ai' ? ' (AI)' : alert.english.complete ? ' (word list)' : ' (partly translated: check with the patient)'}: “{alert.english.text}”</p>}
      <small>Received {new Date(alert.createdAt).toLocaleString()}{alert.encounterId ? <> · <Link href={`/patient/${encodeURIComponent(alert.encounterId)}`}>Open this patient&apos;s visit</Link></> : ' · at registration (no visit yet)'}</small>
      {canAcknowledge ? <button type="button" disabled={busy} onClick={() => acknowledge(alert)}>Acknowledge alert</button>
        : <p className="hint">Read-only: a nurse or doctor must attend to the patient and acknowledge this alert.</p>}
    </li>)}</ul> : <p className="alerts-none">No pending alerts.</p>}
    {acknowledged.length > 0 && <div className="fact-box"><h3>Recently acknowledged</h3><ul>{acknowledged.slice(0, 3).map(alert => <li key={alert.id}>
      “{alert.exactText}” · Acknowledged by {alert.reviewedBy}
    </li>)}</ul></div>}
  </section>;
}
