'use client';

// On screen only: Print and Back. Opened with ?auto=1 (from the assistant or a Print button), the print dialog opens
// by itself once the page is ready; the person still chooses the printer and presses Print.
import { useEffect } from 'react';

export default function PrintToolbar() {
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('auto') !== '1') return;
    const timer = window.setTimeout(() => window.print(), 500);
    return () => window.clearTimeout(timer);
  }, []);
  return <div className="print-toolbar">
    <button type="button" className="secondary-button" onClick={() => (window.history.length > 1 ? window.history.back() : window.close())}>← Back</button>
    <button type="button" className="accent-button" onClick={() => window.print()}>🖨 Print</button>
    <span>Check the page, then print. Each print is recorded in the audit log.</span>
  </div>;
}
