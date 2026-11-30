'use client';

import { useEffect, useState } from 'react';

/** The published hospital name (content contract C6), in English for page headers; a fallback until it loads. */
export default function HospitalName({ fallback }: { fallback: string }) {
  const [name, setName] = useState<string | null>(null);
  useEffect(() => {
    fetch('/api/hospital?lang=en', { cache: 'no-store' })
      .then(response => response.ok ? response.json() as Promise<{ hospital?: { name?: { text?: string } } }> : null)
      .then(body => { if (body?.hospital?.name?.text) setName(body.hospital.name.text); })
      .catch(() => undefined);
  }, []);
  return <>{name ?? fallback}</>;
}
