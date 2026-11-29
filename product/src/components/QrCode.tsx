'use client';

// Renders a URL as a QR code in the browser, so the secret never goes to a third-party service.
// Uses the `qrcode` package once the backend adds it to package.json (requested); until then it shows a
// notice and NEVER falls back to printing the link as text (a shared kiosk must not display the secret).
import { useEffect, useState } from 'react';

type QrModule = { toString: (text: string, options: { type: 'svg'; margin?: number; errorCorrectionLevel?: string }) => Promise<string> };

async function loadQr(): Promise<QrModule | null> {
  try {
    // A computed specifier keeps the build working before the dependency exists.
    const name = 'qrcode';
    const module = await import(/* webpackIgnore: true */ /* @vite-ignore */ name) as QrModule & { default?: QrModule };
    return module.default ?? module;
  } catch { return null; }
}

export default function QrCode({ url, label }: { url: string; label: string }) {
  const [svg, setSvg] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    loadQr().then(qr => qr ? qr.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' }) : Promise.reject(new Error('no qr')))
      .then(text => { if (live) setSvg(text); }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [url]);
  if (failed) return <p className="qr-missing" role="note">QR code is not available on this screen. Please ask the registration desk for your link.</p>;
  if (!svg) return <p aria-busy="true">…</p>;
  // The SVG is generated locally from our own URL by the qrcode library.
  return <div className="qr" role="img" aria-label={label} dangerouslySetInnerHTML={{ __html: svg }} />;
}
