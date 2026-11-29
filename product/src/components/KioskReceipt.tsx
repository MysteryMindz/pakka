'use client';

// After registration: the token, and the patient's own sign-in (auth contract A6). The temporary password is
// returned once. On the screen it is shown in large type and cleared after 2 minutes or on "Done", so the next
// person at a shared kiosk never sees it.
import { useEffect, useState } from 'react';
import type { RegistrationReceipt } from '@/lib/client/api';

const kioskSeconds = 120;
/** "48219370" → "4821 9370": easier to read aloud and copy onto paper. */
const grouped = (password: string) => /^\d{8}$/.test(password) ? `${password.slice(0, 4)} ${password.slice(4)}` : password;

export default function KioskReceipt({ receipt, ui, onDone, ownDevice = false, staffDevice = false }: {
  receipt: RegistrationReceipt;
  /** The patient's own phone: they are already signed in, and the slip stays until they move on. */
  ownDevice?: boolean;
  /** Registered with staff help: the details are for the staff member to hand over. */
  staffDevice?: boolean;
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

  const account = receipt.patientAccount;
  return <section className="panel receipt" aria-label={ui('tokenTitle')}>
    <div className="eyebrow">{ui('tokenTitle')}</div>
    <p className="token-number">{receipt.token}</p>
    <p className="lead">{receipt.department} · {receipt.room}</p>
    {receipt.reviewNeeded && <p className="hint">{ui('receiptReview')}</p>}
    {account && <div className="sign-in-slip" aria-label={ui('receiptSignIn')}>
      <h2>{ui('receiptSignIn')}</h2>
      <dl>
        <dt>{ui('receiptId')}</dt><dd className="slip-value">{account.username}</dd>
        {account.temporaryPassword && <><dt>{ui('receiptPassword')}</dt><dd className="slip-value">{grouped(account.temporaryPassword)}</dd></>}
      </dl>
      <p>{account.temporaryPassword ? (staffDevice ? ui('receiptStaff') : ui('receiptWriteDown')) : ui('receiptReturning')}</p>
    </div>}
    {!ownDevice && <p className="hint">{ui('receiptClears', { seconds: Math.max(0, left) })}</p>}
    <button type="button" onClick={onDone}>{ownDevice ? ui('receiptOpen') : ui('receiptDone')}</button>
  </section>;
}
