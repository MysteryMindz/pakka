// Browser client for the simulated phone registration contract (docs/api-contract-phone.md).
// The simulator uses the real server state machine; it does not invent call outcomes.
export interface PhoneCallView {
  callId: string;
  status: 'active' | 'completed' | 'ended';
  step: 'language' | 'consent' | 'question' | 'confirm' | 'done' | 'ended';
  language: string;
  say: { text: string; language: string; draft: boolean };
  gather: { input: 'digits'; maxDigits: number; finishOnKey: '#' | null } | { input: 'speech' } | null;
  receipt?: { encounterId: string; token: string; department: string; room: string };
  sms?: { to: string; text: string; language: string; draft: boolean; simulated: true };
  alertId?: string | null;
}

export class PhoneApiError extends Error {
  constructor(readonly status: number, message: string, readonly retryAfterSeconds?: number) {
    super(message);
    this.name = 'PhoneApiError';
  }
}

async function request<T>(url: string, body: unknown): Promise<T> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    cache: 'no-store',
  });
  const result = response.status === 204 ? null : await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = result as { error?: string; retryAfterSeconds?: number };
    throw new PhoneApiError(response.status, detail.error ?? `Call failed (${response.status}).`, detail.retryAfterSeconds);
  }
  return result as T;
}

const endpoint = (id: string) => `/api/phone/calls/${encodeURIComponent(id)}`;

export function startPhoneCall(callerNumber: string, syntheticAcknowledged: boolean): Promise<PhoneCallView> {
  return request('/api/phone/calls', { callerNumber, syntheticAcknowledged, actionId: crypto.randomUUID() });
}

export function answerPhoneCall(callId: string, answer: { digits: string } | { speech: string }, actionId: string): Promise<PhoneCallView> {
  return request(`${endpoint(callId)}/input`, { ...answer, actionId });
}

export async function hangUpPhoneCall(callId: string): Promise<void> {
  await request<null>(`${endpoint(callId)}/hangup`, {});
}
