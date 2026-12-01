'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { LanguageCode } from '@/domain/languages';
import { speak, unlockAudio, waitUntilSilent } from '@/lib/client/speak';
import { useLanguage } from '@/lib/client/use-language';
import { useLive } from '@/lib/client/use-live';
import type { QueueSnapshot } from '@/server/registration-service';


/** Department codes from the hospital's published content (content contract C6); a fallback while it loads. */
function usePublishedDepartments(): string[] {
  const [codes, setCodes] = useState<string[]>(['GM']);
  const load = useCallback(() => {
    fetch('/api/hospital?lang=en', { cache: 'no-store' })
      .then(response => response.ok ? response.json() as Promise<{ departments?: { code: string }[] }> : null)
      .then(body => { if (body?.departments?.length) setCodes(body.departments.map(item => item.code)); })
      .catch(() => undefined);
  }, []);
  useEffect(() => { load(); }, [load]);
  useLive(['content'], load);
  return codes;
}

/** The token as people say it ("GM 3"), and the call in each language. Token numbers and rooms only, never names. */
const spokenToken = (token: string) => { const [code, number] = token.split('-'); return `${code.split('').join(' ')} ${Number(number)}`; };
export const ANNOUNCE: Record<'en' | 'hi' | 'ta', (token: string, room: string) => string> = {
  en: (token, room) => `Token ${spokenToken(token)}, please go to ${room}.`,
  hi: (token, room) => `टोकन ${spokenToken(token)}, कृपया ${room} में जाइए।`,
  ta: (token, room) => `டோக்கன் ${spokenToken(token)}, தயவுசெய்து ${room} க்கு செல்லவும்.`,
};
const ANNOUNCE_KEY = 'pakka-board-announce';

export default function PublicBoard() {
  const [queues, setQueues] = useState<QueueSnapshot[]>([]);
  const [message, setMessage] = useState('');
  const departments = usePublishedDepartments();
  const { infoFor } = useLanguage();
  const [tick, setTick] = useState(0);
  const [announce, setAnnounce] = useState(false);
  const [calling, setCalling] = useState<{ token: string; room: string; key: number } | null>(null);
  const lastCalled = useRef<Map<string, string> | null>(null);
  const speaking = useRef<Promise<void>>(Promise.resolve());
  useLive(['queue'], () => setTick(value => value + 1));

  useEffect(() => { try { setAnnounce(window.localStorage.getItem(ANNOUNCE_KEY) === 'on'); } catch { /* private mode */ } }, []);

  const say = useCallback((token: string, room: string) => {
    setCalling({ token, room, key: Date.now() });
    if (!announce) return;
    // One call after another, each in English, Hindi and Tamil, so no announcement talks over the last.
    speaking.current = speaking.current.then(async () => {
      for (const code of ['en', 'hi', 'ta'] as LanguageCode[]) {
        const info = infoFor(code);
        if (!info) continue;
        const result = await speak(ANNOUNCE[code as 'en' | 'hi' | 'ta'](token, room), info);
        if (result === 'server' || result === 'browser') await waitUntilSilent(15_000);
      }
    }).catch(() => undefined);
  }, [announce, infoFor]);

  useEffect(() => {
    let active = true;
    async function refresh() {
      try {
        const results = await Promise.all(departments.map(async code => {
          const response = await fetch(`/api/queue?department=${code}`, { cache: 'no-store' });
          if (!response.ok) throw new Error('Board could not load');
          return response.json() as Promise<QueueSnapshot>;
        }));
        if (!active) return;
        setQueues(results); setMessage('');
        // A newly called token is announced; tokens already called when the board opened are not.
        const previous = lastCalled.current;
        const now = new Map(results.map(queue => [queue.departmentCode, queue.called.at(-1)?.token ?? '']));
        if (previous) for (const queue of results) {
          const latest = queue.called.at(-1);
          if (latest && previous.get(queue.departmentCode) !== latest.token) say(latest.token, latest.room);
        }
        lastCalled.current = now;
      } catch { if (active) setMessage('Board is temporarily unavailable. Ask registration staff.'); }
    }
    void refresh();
    const timer = window.setInterval(refresh, 30_000); // safety net; live updates do the rest
    return () => { active = false; window.clearInterval(timer); };
  }, [departments, tick, say]);

  function toggle() {
    unlockAudio();
    const next = !announce;
    setAnnounce(next);
    try { window.localStorage.setItem(ANNOUNCE_KEY, next ? 'on' : 'off'); } catch { /* private mode */ }
    if (next && infoFor('en')) void speak('Announcements are on.', infoFor('en')!);
  }

  return <section className="panel">
    <div className="board-controls">
      <button type="button" className={announce ? 'accent-button' : 'secondary-button'} aria-pressed={announce} onClick={toggle}>
        {announce ? '🔊 Announcements on' : '🔈 Turn on spoken announcements'}</button>
      <span className="hint">Each call is read in English, हिन्दी and தமிழ்.</span>
    </div>
    {calling && <div className="board-calling" key={calling.key} role="status" aria-live="assertive">
      <span className="board-calling-label">Now calling</span>
      <strong>{calling.token}</strong>
      <span>→ {calling.room}</span>
    </div>}
    <p role="status">{message}</p>
    <div className="board-grid">{queues.map(queue => <div className="board-card" key={queue.departmentCode}>
      <h2>{queue.departmentCode}</h2>
      <p>Last called: <strong>{queue.called.at(-1)?.token ?? 'None'}</strong></p>
      <p>Waiting: {queue.waiting.length}</p>
    </div>)}</div>
  </section>;
}
