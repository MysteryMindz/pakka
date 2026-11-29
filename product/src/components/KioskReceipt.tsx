'use client';

// After registration: the token, and the patient's one-time link. On a shared kiosk the link is shown only as a
// QR code and cleared after 2 minutes or "Done" (auth contract A6). On the patient's own phone it is a button.
import { useEffect, useState } from 'react';
import QrCode from '@/components/QrCode';
import type { RegistrationReceipt } from '@/lib/client/api';

const kioskSeconds = 120;

export default function KioskReceipt({ receipt, ownDevice, ui, onDone }: {
  receipt: RegistrationReceipt;
  ownDevice: boolean;
  ui: (key: string, values?: Record<string, string | number>) => string;
  onDone: () => void;
}) {
  const [left, setLeft] = useState(kioskSeconds);
  useEffect(() => {
    if (ownDevice) return;
    const timer = window.setInterval(() => setLeft(seconds => seconds - 1), 1000);
    return () => window.clearInterval(timer);
  }, [ownDevice]);
  useEffect(() => { if (!ownDevice && left <= 0) onDone(); }, [left, ownDevice, onDone]);

  const link = receipt.patientLink ? new URL(receipt.patientLink.path, window.location.origin).toString() : null;
  return <section className="panel receipt" aria-label={ui('tokenTitle')}>
    <div className="eyebrow">{ui('tokenTitle')}</div>
    <p className="token-number">{receipt.token}</p>
    <p className="lead">{receipt.department} · {receipt.room}</p>
    {receipt.reviewNeeded && <p className="hint">{ui('receiptReview')}</p>}
    {link && (ownDevice
      ? <a className="download-link" href={receipt.patientLink!.path}>{ui('receiptOpen')}</a>
      : <div className="receipt-qr">
        <p><strong>{ui('receiptScan')}</strong></p>
        <QrCode url={link} label={ui('receiptScan')} />
        <p className="hint">{ui('receiptClears', { seconds: Math.max(0, left) })}</p>
      </div>)}
    <button type="button" onClick={onDone}>{ui('receiptDone')}</button>
  </section>;
}
