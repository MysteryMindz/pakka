'use client';

// Pakka speaks first when something needs a person: a new safety alert (danger words or urgent vitals) is read out to
// nurses and doctors, and a reminder set by voice is read out when it falls due. The same words are always shown on
// screen, so sound is never the only channel, and the toggle turns speaking off for this device.
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { speak, unlockAudio } from '@/lib/client/speak';
import { useLanguage } from '@/lib/client/use-language';
import { useLive } from '@/lib/client/use-live';
import styles from './assistant.module.css';

interface Notice { id: string; text: string; tone: 'alert' | 'reminder'; href: string }
type Alert = { id: string; status: string; source: 'danger_phrase' | 'vitals'; encounterId: string | null; createdAt: string };
type Task = { id: string; title: string; encounterId: string; status: string; dueAt: string | null };

const SPEAK_KEY = 'pakka-speak-alerts';
const ANNOUNCED_KEY = 'pakka-announced-reminders';
const shortCase = (id: string | null) => id ? id.replace(/^SYN-/, '') : 'registration';

function announced(): Set<string> {
  try { return new Set(JSON.parse(window.sessionStorage.getItem(ANNOUNCED_KEY) ?? '[]') as string[]); } catch { return new Set(); }
}

export default function VoiceWatch({ role }: { role: string }) {
  const { info } = useLanguage();
  const [on, setOn] = useState(true);
  const [notices, setNotices] = useState<Notice[]>([]);
  const seenAlerts = useRef<Set<string> | null>(null);
  const clinical = ['nurse', 'doctor', 'admin'].includes(role);

  useEffect(() => {
    try { setOn(window.localStorage.getItem(SPEAK_KEY) !== 'off'); } catch { /* private mode */ }
    // Sound needs one tap on the page first (browser rule); any tap will do.
    const unlock = () => unlockAudio();
    window.addEventListener('pointerdown', unlock, { once: true });
    return () => window.removeEventListener('pointerdown', unlock);
  }, []);

  const say = useCallback((notice: Notice) => {
    setNotices(previous => [notice, ...previous.filter(item => item.id !== notice.id)].slice(0, 3));
    if (on && info) void speak(notice.text, info);
  }, [on, info]);

  const checkAlerts = useCallback(async () => {
    if (!clinical) return;
    const response = await fetch('/api/safety-alerts', { cache: 'no-store' }).catch(() => null);
    if (!response?.ok) return;
    const alerts = (await response.json() as Alert[]).filter(alert => alert.status === 'pending');
    // Alerts already waiting when the screen opened are on the queue page; only new ones are spoken.
    if (!seenAlerts.current) { seenAlerts.current = new Set(alerts.map(alert => alert.id)); return; }
    for (const alert of alerts) {
      if (seenAlerts.current.has(alert.id)) continue;
      seenAlerts.current.add(alert.id);
      say({ id: alert.id, tone: 'alert', href: role === 'doctor' && alert.encounterId ? `/doctor/${encodeURIComponent(alert.encounterId)}` : '/nurse',
        text: alert.source === 'vitals' ? `Urgent: vitals on ${shortCase(alert.encounterId)} need attention now.` : `Urgent: danger words at ${shortCase(alert.encounterId)}. Please check the patient.` });
    }
  }, [clinical, role, say]);

  const checkReminders = useCallback(async () => {
    const response = await fetch('/api/tasks?view=inbox', { cache: 'no-store' }).catch(() => null);
    if (!response?.ok) return;
    const { tasks } = await response.json() as { tasks: Task[] };
    const done = announced();
    const now = Date.now();
    for (const task of tasks) {
      if (!task.dueAt || done.has(task.id) || !['sent', 'acknowledged'].includes(task.status) || Date.parse(task.dueAt) > now) continue;
      done.add(task.id);
      say({ id: task.id, tone: 'reminder', href: `/tasks?visit=${encodeURIComponent(task.encounterId)}`, text: `Reminder for ${shortCase(task.encounterId)}: ${task.title}.` });
    }
    try { window.sessionStorage.setItem(ANNOUNCED_KEY, JSON.stringify([...done].slice(-200))); } catch { /* private mode */ }
  }, [say]);

  useLive(clinical ? ['alerts'] : [], () => void checkAlerts(), { fallbackMs: 20_000, enabled: clinical });
  useEffect(() => { void checkAlerts(); }, [checkAlerts]);
  // Reminders fall due with time, not with a change, so they are checked every 20 seconds.
  useEffect(() => {
    void checkReminders();
    const timer = setInterval(() => void checkReminders(), 20_000);
    return () => clearInterval(timer);
  }, [checkReminders]);

  function toggle() {
    unlockAudio();
    const next = !on;
    setOn(next);
    try { window.localStorage.setItem(SPEAK_KEY, next ? 'on' : 'off'); } catch { /* private mode */ }
  }

  return <div className={styles.watch} aria-live="assertive">
    {notices.map(notice => <div key={notice.id} className={`${styles.notice} ${notice.tone === 'alert' ? styles.noticeAlert : ''}`} role={notice.tone === 'alert' ? 'alert' : 'status'}>
      <span aria-hidden="true">{notice.tone === 'alert' ? '⚠' : '⏰'}</span>
      <p>{notice.text} <Link href={notice.href}>Open</Link></p>
      <button type="button" aria-label="Dismiss" onClick={() => setNotices(previous => previous.filter(item => item.id !== notice.id))}>×</button>
    </div>)}
    <button type="button" className={styles.speakToggle} aria-pressed={on} onClick={toggle} aria-label={on ? 'Spoken alerts on' : 'Spoken alerts off'} title={clinical ? 'Pakka reads new urgent alerts and your reminders aloud' : 'Pakka reads your reminders aloud'}>
      <span aria-hidden="true">{on ? '🔊' : '🔇'}</span> <span className={styles.speakLabel}>{on ? 'Spoken alerts on' : 'Spoken alerts off'}</span>
    </button>
  </div>;
}
