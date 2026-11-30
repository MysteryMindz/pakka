import Link from 'next/link';
import { getSessionUser } from '@/server/auth';
import { dataMode } from '@/server/config';

export const dynamic = 'force-dynamic';

const homes: Record<string, { href: string; label: string }> = {
  doctor: { href: '/doctor', label: 'My patients' },
  nurse: { href: '/nurse', label: 'Queue and alerts' },
  desk: { href: '/nurse', label: 'Queue and registration help' },
  admin: { href: '/admin', label: 'Accounts, content and audit' },
  patient: { href: '/patient', label: 'My visit' },
};

const workflow = [
  ['01', 'Mitra spots the gap', 'A red checklist item shows exactly what is missing before the claim pack can be prepared.'],
  ['02', 'Pakka asks the doctor', 'The question is focused: “Which stent, and what size?” It can be spoken or shown as text.'],
  ['03', 'Doctor confirms the words', 'Wispr Flow provides the draft transcript. The doctor reviews it before anything becomes a clinical fact.'],
  ['04', 'Evidence stays separate', 'A spoken document mention never counts as an attachment. The sticker remains red until the file is reviewed.'],
];

export default async function HomePage() {
  const user = await getSessionUser();
  const synthetic = dataMode() === 'synthetic';
  const home = user ? homes[user.role] : null;

  return <main className="landing-page" id="main">
    <nav className="landing-nav" aria-label="Primary navigation">
      <Link className="landing-brand" href="/">
        <span className="brand-mark" aria-hidden="true">P</span>
        <span><strong>Pakka</strong><small>Voice-first hospital workflow</small></span>
      </Link>
      <div className="landing-nav-actions">
        {synthetic && <span className="synthetic-pill">Synthetic demo</span>}
        {user && home ? <Link className="nav-link" href={home.href}>Continue to {home.label} →</Link> : <Link className="nav-link" href="/login">Staff sign-in</Link>}
      </div>
    </nav>

    {synthetic && <p className="landing-demo-note" role="note">Synthetic demonstration: fictional patients and a fictional hospital. Do not enter real patient details. No claim is submitted to a government portal.</p>}

    <section className="landing-hero" aria-labelledby="landing-title">
      <div className="hero-copy">
        <p className="eyebrow">Ayushman Mitra + doctor voice workflow</p>
        <h1 id="landing-title">A voice-first workflow for every missing claim detail.</h1>
        <p className="hero-lead">Pakka helps Ayushman Mitras ask busy doctors focused questions, verify the words, and prepare safer, package-specific claim packs for patients.</p>
        <div className="hero-actions">
          <Link className="hero-button primary" href="/login?next=%2Fdesk%2FSYN-IPD-001">Open the synthetic demo <span aria-hidden="true">↗</span></Link>
          <a className="hero-button secondary" href="#how-it-works">See how it works</a>
        </div>
        <p className="hero-footnote"><strong>AI-assisted, clinician-verified.</strong> Pakka leaves unsaid values blank and never predicts claim approval.</p>
      </div>

      <div className="case-preview" aria-label="Illustrative synthetic angioplasty case preview">
        <div className="case-preview-topline"><span className="case-kicker">Illustrative case · SYN-IPD-001</span><span className="case-clock">7-day target</span></div>
        <div className="case-person"><div><p className="case-name">Ramesh</p><p className="case-meta">72 years · Angioplasty · 1 stent</p></div><span className="case-state">Needs review</span></div>
        <div className="case-countdown"><span>Claim preparation window</span><strong>5 days left</strong></div>
        <div className="case-checklist">
          <div className="preview-check missing"><span className="check-dot" aria-hidden="true">!</span><span><strong>Stent detail</strong><small>Doctor answer needed</small></span><em>Missing</em></div>
          <div className="preview-check missing"><span className="check-dot" aria-hidden="true">!</span><span><strong>Stent sticker</strong><small>Attach and review actual label</small></span><em>Missing</em></div>
          <div className="preview-check ready"><span className="check-dot" aria-hidden="true">✓</span><span><strong>Discharge status</strong><small>From the confirmed record</small></span><em>Ready</em></div>
        </div>
        <div className="case-preview-footer"><span className="voice-badge"><span aria-hidden="true">●</span> Voice question ready</span><span>Same workflow, every case</span></div>
      </div>
    </section>

    <section className="trust-strip" aria-label="Pakka principles">
      <div><strong>Visible words</strong><span>Transcript before save</span></div>
      <div><strong>Safe handoff</strong><span>Source beside every fact</span></div>
      <div><strong>Separate evidence</strong><span>Speech never replaces a file</span></div>
      <div><strong>Honest status</strong><span>Prepare, don&apos;t promise approval</span></div>
    </section>

    <section className="workflow-section" id="how-it-works" aria-labelledby="workflow-title">
      <div className="section-heading"><p className="eyebrow">The missing-answer loop</p><h2 id="workflow-title">One focused question. One confirmed handoff.</h2><p>Pakka keeps each patient&apos;s package checklist, the doctor&apos;s words, and the required documents in the same versioned case. Ramesh is our illustrative angioplasty example, not the limit of the workflow.</p></div>
      <div className="workflow-grid">{workflow.map(([number, title, description]) => <article className="workflow-card" key={number}><span className="workflow-number">{number}</span><h3>{title}</h3><p>{description}</p></article>)}</div>
    </section>

    <section className="round-two-section" aria-labelledby="round-two-title">
      <div><p className="eyebrow">Round 2 expansion</p><h2 id="round-two-title">The claim desk is the anchor. The hospital journey is the platform.</h2><p>After the claim flow is clear, Pakka carries the same voice-and-verification layer through registration, nurse intake, doctor care plans, patient guidance, discharge, and future package checklists.</p></div>
      <div className="round-two-links"><Link href="/login?next=%2Fdesk%2FSYN-IPD-001">Ayushman Mitra claim desk <span>↗</span></Link><Link href="/h/demo-ggh/register">Patient voice registration <span>↗</span></Link><Link href="/doctor">Doctor worklist <span>↗</span></Link><Link href="/nurse">Nurse queue and alerts <span>↗</span></Link><Link href="/board">Public token board <span>↗</span></Link></div>
    </section>

    <section className="patient-start" aria-label="Start">
      <div className="section-heading"><p className="eyebrow">For patients and families</p><h2>Visiting the hospital today?</h2></div>
      <div className="home-grid">
        <Link className="home-card" href="/h/demo-ggh/register"><span className="home-icon" aria-hidden="true">🎤</span><strong>Register for today</strong><span>Answer a few questions by voice or typing, in your language. You get a token and your own sign-in.</span></Link>
        <Link className="home-card" href={user?.role === 'patient' ? '/patient' : '/login?next=%2Fpatient'}><span className="home-icon" aria-hidden="true">📋</span><strong>See my visit</strong><span>Sign in with the ID and password from your registration slip: your token, your care plan and your steps today.</span></Link>
        <Link className="home-card" href="/h/demo-ggh/ask"><span className="home-icon" aria-hidden="true">❓</span><strong>Ask the hospital</strong><span>Where is the pharmacy? When does the OPD open? Ask by voice in your language.</span></Link>
        <Link className="home-card" href="/board"><span className="home-icon" aria-hidden="true">🔢</span><strong>Token board</strong><span>Which tokens are being called now. Token numbers only, never names.</span></Link>
        {synthetic && <Link className="home-card" href="/phone"><span className="home-icon" aria-hidden="true">☎</span><strong>Try a phone call</strong><span>Use a browser simulator to hear prompts, press keypad answers and speak or type registration details. No phone line or SMS is used.</span></Link>}
      </div>
      <p className="note">In an emergency, go to the emergency entrance or tell any staff member straight away. Do not wait for the app.</p>
    </section>

    <footer className="landing-footer"><span><strong>Pakka</strong> · spoken, checked, never guessed.</span><span>Synthetic prototype · fictional data only</span></footer>
  </main>;
}
