'use client';

// Live updates (docs/api-contract-live.md): one EventSource per screen. Events carry no data; on `ready` and on each
// `change` the screen re-reads through its usual guarded endpoint. If the stream can't open (401/403/503) the screen
// falls back to refreshing every 30 seconds. `expired` means the login ended: go to sign-in, don't reconnect.
import { useEffect, useRef } from 'react';

export type LiveTopic = 'queue' | 'content' | 'alerts' | 'worklist' | 'schemes' | 'tasks' | `visit:${string}`;

export function useLive(topics: LiveTopic[], onChange: () => void, options: { fallbackMs?: number; enabled?: boolean } = {}) {
  const callback = useRef(onChange);
  callback.current = onChange;
  const key = topics.join(',');
  const { fallbackMs = 30_000, enabled = true } = options;

  useEffect(() => {
    if (!enabled || !key || typeof window === 'undefined') return;
    let fallback: ReturnType<typeof setInterval> | null = null;
    let pending: ReturnType<typeof setTimeout> | null = null;
    // Several changes in a burst (for example a save that touches the plan and the guide) cause one re-read.
    const reread = () => { if (pending) clearTimeout(pending); pending = setTimeout(() => callback.current(), 250); };
    const startFallback = () => { if (!fallback) fallback = setInterval(() => callback.current(), fallbackMs); };

    if (!('EventSource' in window)) { startFallback(); return () => { if (fallback) clearInterval(fallback); }; }
    const source = new EventSource(`/api/events?topics=${encodeURIComponent(key)}`);
    source.addEventListener('ready', () => { if (fallback) { clearInterval(fallback); fallback = null; } reread(); });
    source.addEventListener('change', reread);
    source.addEventListener('expired', () => {
      source.close();
      window.location.assign(`/login?next=${encodeURIComponent(window.location.pathname)}`);
    });
    // EventSource retries a dropped connection by itself; a refused one (4xx/503) ends CLOSED: refresh slowly instead.
    source.onerror = () => { if (source.readyState === EventSource.CLOSED) startFallback(); };
    return () => { source.close(); if (fallback) clearInterval(fallback); if (pending) clearTimeout(pending); };
  }, [key, fallbackMs, enabled]);
}
