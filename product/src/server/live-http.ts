// Live updates over Server-Sent Events (docs/api-contract-live.md). Events say only which topic changed; screens
// then re-read through their usual guarded endpoints, so the stream never carries patient data.
import type { AccountRole } from './auth-store';
import { authStore, guard, tokenFrom, VISIT_READERS } from './auth';
import { LiveVersions, parseTopic, visitOfTopic, type Topic } from './live';

type RoleTopic = 'alerts' | 'worklist' | 'schemes' | 'tasks';
const TOPIC_ROLES: Record<RoleTopic, readonly AccountRole[]> = {
  alerts: ['nurse', 'doctor', 'admin'],
  worklist: ['doctor', 'admin'],
  schemes: ['desk', 'admin'],
  tasks: ['doctor', 'nurse', 'desk', 'admin'],
};
const isRoleTopic = (topic: Topic): topic is RoleTopic => topic === 'alerts' || topic === 'worklist' || topic === 'schemes' || topic === 'tasks';
const MAX_TOPICS = 8;
const MAX_STREAMS = 500;
const PING_MS = 25_000;
const SESSION_CHECK_MS = 30_000;

const globalLive = globalThis as typeof globalThis & { pakkaLiveVersions?: LiveVersions; pakkaLiveStreams?: number };
export function liveVersions(): LiveVersions {
  if (!globalLive.pakkaLiveVersions) globalLive.pakkaLiveVersions = new LiveVersions();
  return globalLive.pakkaLiveVersions;
}
const intervalMs = () => {
  const value = Number(process.env.PAKKA_LIVE_INTERVAL_MS);
  return Number.isInteger(value) && value >= 20 && value <= 60_000 ? value : 2000;
};

const error = (status: number, message: string, extra: Record<string, unknown> = {}) =>
  Response.json({ error: message, ...extra }, { status, headers: { 'Cache-Control': 'no-store' } });

/** Whether the stream's session may still follow every topic (re-checked without counting as activity). */
function stillAllowed(token: string | null, topics: Topic[]): boolean {
  const needsLogin = topics.some(topic => topic !== 'queue' && topic !== 'content');
  if (!needsLogin) return true;
  const session = authStore().session(token, Date.now(), false);
  if (!('user' in session) || session.user.mustChangePassword) return false;
  const { user } = session;
  return topics.every(topic => {
    if (topic === 'queue' || topic === 'content') return true;
    if (isRoleTopic(topic)) return TOPIC_ROLES[topic].includes(user.role);
    const visitId = visitOfTopic(topic)!;
    if (!VISIT_READERS.includes(user.role)) return false;
    return user.role !== 'patient' || authStore().patientOwnsVisit(user.id, visitId);
  });
}

export function eventsResponse(request: Request): Response {
  const raw = (new URL(request.url).searchParams.get('topics') ?? '').split(',').map(item => item.trim()).filter(Boolean);
  const topics = [...new Set(raw)].map(parseTopic);
  if (!topics.length || topics.length > MAX_TOPICS || topics.some(topic => topic === null)) {
    return error(422, `topics must be 1 to ${MAX_TOPICS} of queue, content, alerts, worklist, schemes, tasks, visit:<id>.`);
  }
  const wanted = topics as Topic[];
  // Opening the stream is a real request: it is checked and audited like reading each topic.
  for (const topic of wanted) {
    if (topic === 'queue' || topic === 'content') continue;
    const check = isRoleTopic(topic)
      ? guard(request, { roles: TOPIC_ROLES[topic], action: `live.${topic}` })
      : guard(request, { roles: VISIT_READERS, action: 'live.visit', visitId: visitOfTopic(topic) });
    if ('response' in check) return check.response;
  }
  if ((globalLive.pakkaLiveStreams ?? 0) >= MAX_STREAMS) return error(503, 'Too many live screens are open; this screen will refresh by itself.');

  const token = tokenFrom(request);
  const versions = liveVersions();
  const encoder = new TextEncoder();
  let timers: ReturnType<typeof setInterval>[] = [];
  let open = true;
  const stop = () => {
    if (!open) return;
    open = false;
    for (const timer of timers) clearInterval(timer);
    timers = [];
    globalLive.pakkaLiveStreams = Math.max(0, (globalLive.pakkaLiveStreams ?? 1) - 1);
  };

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      globalLive.pakkaLiveStreams = (globalLive.pakkaLiveStreams ?? 0) + 1;
      const send = (text: string) => {
        if (!open) return;
        try { controller.enqueue(encoder.encode(text)); } catch { stop(); }
      };
      const event = (name: string, data: unknown) => send(`event: ${name}\ndata: ${JSON.stringify(data)}\n\n`);
      const end = (name: string) => {
        event(name, {});
        stop();
        try { controller.close(); } catch { /* already closed */ }
      };
      const last = new Map<Topic, string>(wanted.map(topic => [topic, versions.version(topic)]));
      send('retry: 5000\n\n');
      event('ready', { versions: Object.fromEntries(last) });
      timers.push(setInterval(() => {
        for (const topic of wanted) {
          const version = versions.version(topic);
          if (version !== last.get(topic)) {
            last.set(topic, version);
            event('change', { topic, version });
          }
        }
      }, intervalMs()));
      timers.push(setInterval(() => send(': ping\n\n'), PING_MS));
      // A logout, an idle timeout or a role change ends the stream; the screen then goes to the login page.
      timers.push(setInterval(() => { if (!stillAllowed(token, wanted)) end('expired'); }, Math.min(SESSION_CHECK_MS, intervalMs() * 5)));
      request.signal.addEventListener('abort', () => { stop(); try { controller.close(); } catch { /* already closed */ } });
    },
    cancel() { stop(); },
  });
  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
