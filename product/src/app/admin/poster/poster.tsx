'use client';

// The entrance poster (B13): a QR code that opens voice registration on the patient's own phone, with the same
// three lines in every prototype language. The admin checks the address phones will reach, then prints.
import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import { posterTarget, type PosterWarning } from '@/domain/poster';

export interface PosterLanguage {
  code: string;
  name: string;
  nativeName: string;
  /** The pack is a draft translation, not yet checked by a native speaker. */
  draft: boolean;
  title: string;
  scan: string;
  help: string;
  demo: string;
}

const warningText: Record<PosterWarning, string> = {
  local: 'Phones cannot open this address: it points at this computer. Use the address phones reach Pakka at, such as the hospital’s https address or an HTTPS tunnel to this computer.',
  'not-https': 'Phones allow the microphone only on https:// addresses. On this address patients can still type their answers, but cannot speak them.',
};

export default function PosterMaker({ initialAddress, fromSetting, languages, synthetic }: {
  initialAddress: string;
  /** The address came from PAKKA_PUBLIC_URL rather than from how this page was opened. */
  fromSetting: boolean;
  languages: PosterLanguage[];
  synthetic: boolean;
}) {
  const [address, setAddress] = useState(initialAddress);
  const [qr, setQr] = useState<{ url: string; image: string } | null>(null);
  const target = posterTarget(address);
  const url = target.ok ? target.url : null;

  useEffect(() => {
    if (!url) return;
    let current = true;
    QRCode.toString(url, { type: 'svg', errorCorrectionLevel: 'M', margin: 2, color: { dark: '#000000', light: '#ffffff' } })
      .then(svg => { if (current) setQr({ url, image: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` }); })
      .catch(() => { if (current) setQr(null); });
    return () => { current = false; };
  }, [url]);

  const image = qr && qr.url === url ? qr.image : null;
  const drafts = languages.filter(language => language.draft).map(language => language.name);

  return <>
    <section className="panel no-print" aria-label="Poster address">
      <h2>Address on the poster</h2>
      <label className="field-label" htmlFor="poster-address">Address patients&rsquo; phones open Pakka at</label>
      <input id="poster-address" className="poster-address" type="url" inputMode="url" autoCapitalize="none" spellCheck={false}
        value={address} onChange={event => setAddress(event.target.value)} />
      <p className="hint">{fromSetting ? 'From the PAKKA_PUBLIC_URL setting.' : 'This is the address you opened this page at. Set PAKKA_PUBLIC_URL to start from the hospital’s address.'}</p>
      {!target.ok && <p className="hint poster-problem" role="alert">{target.error}</p>}
      {target.ok && <>
        <p>The QR code opens <code className="poster-url">{target.url}</code></p>
        {target.warnings.map(warning => <p key={warning} className="hint poster-problem" role="alert">{warningText[warning]}</p>)}
      </>}
      {drafts.length > 0 && <p className="hint">The {drafts.join(' and ')} text is a draft translation. Have a native speaker check it before the poster goes up in a real hospital.</p>}
      <button type="button" disabled={!image} onClick={() => window.print()}>Print poster</button>
    </section>

    <article className="poster" aria-label="Poster preview">
      <p className="poster-hospital">Synthetic Demo General Hospital · OPD</p>
      <div className="poster-titles">
        {languages.map(language => <h2 key={language.code} lang={language.code}>{language.title}</h2>)}
      </div>
      <div className="poster-code">
        {image ? <img src={image} alt={`QR code that opens ${url}`} width={320} height={320} /> : <div className="poster-code-empty">No QR code yet: fix the address above.</div>}
        {url && <p className="poster-link">{url}</p>}
      </div>
      <ul className="poster-steps">
        {languages.map(language => <li key={language.code} lang={language.code}>
          <span className="poster-language">{language.nativeName}</span> {language.scan}
          <span className="poster-help">{language.help}</span>
        </li>)}
      </ul>
      {synthetic && <p className="poster-demo">{languages.map(language => <span key={language.code} lang={language.code}>{language.demo}</span>)}</p>}
    </article>
  </>;
}
