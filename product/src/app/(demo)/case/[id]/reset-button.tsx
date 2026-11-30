'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

export default function ResetDemoButton({ id }: { id: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function reset() {
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/demo/reset', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id }) });
      if (!response.ok) throw new Error('Reset failed');
      router.refresh();
    } catch {
      setError('Could not reset the synthetic case. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return <div><button type="button" onClick={reset} disabled={busy}>{busy ? 'Resetting…' : 'Reset synthetic case'}</button>{error && <p role="alert">{error}</p>}</div>;
}
