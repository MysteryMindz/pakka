'use client';

import { useEffect, useState } from 'react';
import { getConfig, type AppConfig } from '@/lib/client/api';

/** Shows "Demo mode" when no AI keys are set (GET /api/config), plus the pack's fictional-data reminder. */
export default function DemoBanner({ reminder }: { reminder?: string }) {
  const [config, setConfig] = useState<AppConfig | null>(null);
  useEffect(() => { getConfig().then(setConfig).catch(() => setConfig(null)); }, []);
  if (!config?.demoMode && !reminder) return null;
  return <div className="demo-banner" role="note" aria-label="Demo notice">
    {config?.demoMode && <strong>Demo mode: no AI keys; rule-based answers.</strong>}
    {reminder && <span>{reminder}</span>}
  </div>;
}
