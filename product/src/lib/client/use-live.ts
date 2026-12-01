'use client';

// Live updates (docs/api-contract-live.md). Events carry no data; on `ready` and on each `change` the screen re-reads
// through its usual guarded endpoint. If the stream can't open (401/403/503) the screen falls back to refreshing every
// 30 seconds. `expired` means the login ended: go to sign-in, don't reconnect.
//
// Panels that watch the same topics SHARE one EventSource. Browsers allow only about six open connections to a site
// over HTTP/1.1, and each EventSource holds one open for good: the doctor's visit page has five panels watching the
// same visit, and with one connection each (plus the alerts watcher) every other request on the page queued forever.
import { useEffect, useRef } from 'react';

export type LiveTopic = 'queue' | 'content' | 'alerts' | 'worklist' | 'schemes' | 'tasks' | `visit:${string}`;

interface Subscriber { ready: () => void; change: () => void; closed: () => void }
interface Shared { source: EventSource; subscribers: Set<Subscriber>; open: boolean }
const sources = new Map<string, Shared>();

/** Joins the one EventSource for these topics (opening it for the first subscriber). Returns the leave function. */
function subscribe(key: string, subscriber: Subscriber): () => void {
  let shared = sources.get(key);
  if (!shared) {
    const source = new EventSource(`/api/events?topics=${encodeURIComponent(key)}`);
    const created: Shared = { source, subscribers: new Set(), open: false };
    source.addEventListener('ready', () => { created.open = true; created.subscribers.forEach(item => item.ready()); });
    source.addEventListener('change', () => created.subscribers.forEach(item => item.change()));
    source.addEventListener('expired', () => {
      source.close();
      sources.delete(key);
      window.location.assign(`/login?next=${encodeURIComponent(window.location.pathname)}`);
    });
    // EventSource retries a dropped connection by itself; a refused one (4xx/503) ends CLOSED: refresh slowly instead.
    source.onerror = () => {
      if (source.readyState !== EventSource.CLOSED) return;
      sources.delete(key);
      created.subscribers.forEach(item => item.closed());
    };
    sources.set(key, created);
    shared = created;
  }
  const joined = shared;
  joined.subscribers.add(subscriber);
  // Joining a stream that is already open: there is no new `ready`, so read once now.
  if (joined.open) subscriber.ready();
  return () => {
    joined.subscribers.delete(subscriber);
    if (!joined.subscribers.size) { joined.source.close(); if (sources.get(key) === joined) sources.delete(key); }
  };
}

export function useLive(topics: LiveTopic[], onChange: () => void, options: { fallbackMs?: number; enabled?: boolean } = {}) {
  const callback = useRef(onChange);
  callback.current = onChange;
  const key = [...topics].sort().join(',');
  const { fallbackMs = 30_000, enabled = true } = options;

  useEffect(() => {
    if (!enabled || !key || typeof window === 'undefined') return;
    let fallback: ReturnType<typeof setInterval> | null = null;
    let pending: ReturnType<typeof setTimeout> | null = null;
    // Several changes in a burst (for example a save that touches the plan and the guide) cause one re-read.
    const reread = () => { if (pending) clearTimeout(pending); pending = setTimeout(() => callback.current(), 250); };
    const startFallback = () => { if (!fallback) fallback = setInterval(() => callback.current(), fallbackMs); };

    if (!('EventSource' in window)) { startFallback(); return () => { if (fallback) clearInterval(fallback); }; }
    const leave = subscribe(key, {
      ready: () => { if (fallback) { clearInterval(fallback); fallback = null; } reread(); },
      change: reread,
      closed: startFallback,
    });
    return () => { leave(); if (fallback) clearInterval(fallback); if (pending) clearTimeout(pending); };
  }, [key, fallbackMs, enabled]);
}
