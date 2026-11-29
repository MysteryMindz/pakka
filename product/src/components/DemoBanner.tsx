'use client';

import { useEffect, useState } from 'react';
import { getConfig, type AppConfig } from '@/lib/client/api';

/**
 * Top-of-page notices from GET /api/config. In synthetic data mode: the pack's "fictional details only" reminder.
 * When no AI key is set: that answers come from rules. Neither shows in real mode with AI configured.
 */
export default function DemoBanner({ reminder }: { reminder?: string }) {
  const [config, setConfig] = useState<AppConfig | null>(null);
  useEffect(() => { getConfig().then(setConfig).catch(() => setConfig(null)); }, []);
  if (!config) return null;
  const synthetic = config.dataMode !== 'real';
  const showReminder = synthetic && Boolean(reminder);
  if (!config.demoMode && !showReminder) return null;
  return <div className="demo-banner" role="note" aria-label="Notice">
    {config.demoMode && <strong>{synthetic ? 'Demo mode: no AI keys; rule-based answers.' : 'Rule-based answers (no AI key configured).'}</strong>}
    {showReminder && <span>{reminder}</span>}
  </div>;
}
