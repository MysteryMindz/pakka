// The Ayushman desk claim pack runs on an illustrative demo rule, so it is synthetic-only until official
// package rules are loaded. In real data mode, screens show this instead of upload and sign-off controls.
export const claimPackRealModeMessage = 'The Ayushman desk claim pack uses illustrative demo rules and works only with synthetic data until official package rules are loaded.';

export default function ClaimPackUnavailable() {
  return <section className="panel" role="note" aria-label="Claim pack unavailable">
    <h2>Claim pack not available</h2>
    <p>{claimPackRealModeMessage}</p>
    <p className="hint">File claims through the hospital&apos;s existing portal as usual.</p>
  </section>;
}
