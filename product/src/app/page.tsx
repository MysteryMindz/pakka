import Link from 'next/link';
import { getSessionUser } from '@/server/auth';
import { dataMode } from '@/server/config';
import './landing.css';

export const dynamic = 'force-dynamic';

const homes: Record<string, { href: string; label: string }> = {
  doctor: { href: '/doctor', label: 'My patients' },
  nurse: { href: '/nurse', label: 'Queue and alerts' },
  desk: { href: '/nurse', label: 'Queue and registration help' },
  admin: { href: '/admin', label: 'Accounts, content and audit' },
  patient: { href: '/patient', label: 'My visit' },
};

const DEMO_CASE = '/login?next=%2Fdesk%2FSYN-IPD-001';

type IconName = 'mic' | 'check' | 'shield' | 'file' | 'eye' | 'clipboard' | 'stethoscope' | 'heart' | 'user' | 'question' | 'hash' | 'phone' | 'arrow' | 'globe';

const paths: Record<IconName, string> = {
  mic: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Zm7 9a7 7 0 0 1-14 0m7 7v3',
  check: 'm5 12.5 4.5 4.5L19 7.5',
  shield: 'M12 3 4.5 6v5.5c0 4.6 3.2 8.4 7.5 9.5 4.3-1.1 7.5-4.9 7.5-9.5V6L12 3Zm-3.5 9 2.5 2.5 4.5-4.5',
  file: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Zm0 0v5h5M9 13h6M9 17h4',
  eye: 'M2.5 12S6 5 12 5s9.5 7 9.5 7-3.5 7-9.5 7-9.5-7-9.5-7Zm9.5 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
  clipboard: 'M9 4h6m-6 0a1 1 0 0 0-1 1v1h8V5a1 1 0 0 0-1-1M9 4H7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-2M9 12l2 2 4-4',
  stethoscope: 'M6 3v6a4 4 0 0 0 8 0V3M10 13v2a5 5 0 0 0 10 0v-2m0 0a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z',
  heart: 'M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10Z',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 9a7 7 0 0 1 14 0',
  question: 'M9.2 9a3 3 0 0 1 5.8 1c0 2-3 2.5-3 4.5M12 18h.01M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z',
  hash: 'M5 9h14M5 15h14M10 3 8 21M16 3l-2 18',
  phone: 'M8.5 4.5 6 3 3 6c0 8 7 15 15 15l3-3-1.5-2.5-4-1.5-2 2c-2.5-1-4.5-3-5.5-5.5l2-2-1.5-4Z',
  arrow: 'M7 17 17 7m0 0H9m8 0v8',
  globe: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm-9-9h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3Z',
};

function Icon({ name }: { name: IconName }) {
  return <svg className="lp-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d={paths[name]} /></svg>;
}

const promises: [string, IconName][] = [
  ['Doctor confirms every word', 'check'],
  ['Speech never replaces a file', 'file'],
  ['No approval predictions', 'shield'],
];

const numbers: [string, string, string][] = [
  ['0', 'values guessed', 'An unsaid value stays blank. Pakka never fills it in for the doctor.'],
  ['1', 'question at a time', 'Each ask names exactly what the package checklist is missing.'],
  ['3', 'patient languages', 'English, Hindi and Tamil, by voice or by typing.'],
  ['4', 'roles, one case', 'Mitra, doctor, nurse and patient share one versioned record.'],
];

const fixes: [IconName, string, string, string][] = [
  ['stethoscope', 'Chasing answers', 'The Mitra waits outside the ward to ask one doctor for one stent size.', 'One focused question reaches the doctor, spoken or as text, with the case beside it.'],
  ['eye', 'Unclear sources', 'An answer remembered later is typed in, and nobody can say who said it.', 'The doctor sees their own words, confirms them, and the source stays beside every fact.'],
  ['file', 'Words treated as proof', '“I mentioned the sticker” gets counted as if the sticker were attached.', 'A spoken mention never counts as evidence. The item stays red until the file is reviewed.'],
];

const steps: [string, string, string][] = [
  ['01', 'Mitra spots the gap', 'A red checklist item shows exactly what is missing before the claim pack can be prepared.'],
  ['02', 'Pakka asks the doctor', 'The question is focused: “Which stent, and what size?” It can be spoken or shown as text.'],
  ['03', 'Doctor confirms the words', 'Wispr Flow provides the draft transcript. The doctor reviews it before anything becomes a clinical fact.'],
  ['04', 'Evidence stays separate', 'A spoken document mention never counts as an attachment. The sticker remains red until the file is reviewed.'],
];

const timeline: [string, string, string, 'done' | 'wait' | 'warn'][] = [
  ['09:12', 'Angioplasty package checklist built', 'Done', 'done'],
  ['09:14', 'Stent question sent to the treating doctor', 'Sent', 'done'],
  ['10:02', 'Spoken answer transcribed as a draft', 'Needs confirming', 'warn'],
  ['10:03', 'Doctor confirmed the stent detail', 'Confirmed', 'done'],
  ['10:40', 'Stent sticker photo attached', 'Awaiting review', 'wait'],
];

const roles: [IconName, string, string, string][] = [
  ['clipboard', 'Ayushman Mitra claim desk', 'Package checklists, focused questions and claim packs that are prepared, never promised.', DEMO_CASE],
  ['stethoscope', 'Doctor worklist', 'Answer open questions by voice between rounds, then confirm the transcript.', '/doctor'],
  ['heart', 'Nurse queue and alerts', 'Intake and alerts in one queue, with the same verify-before-save rule.', '/nurse'],
  ['user', 'Patient voice registration', 'Patients register in their own language and leave with a token and a sign-in.', '/h/demo-ggh/register'],
];

const faqs: [string, string][] = [
  ['Does Pakka tell us whether a claim will be approved?', 'No. Pakka shows what is ready and what is missing for the package. It prepares the claim pack and never predicts approval.'],
  ['Can a doctor’s spoken answer count as a document?', 'No. If a doctor says “the sticker is in the file”, the stent sticker item stays red until the actual file is attached and reviewed.'],
  ['What happens if the doctor doesn’t say a value?', 'It stays blank. Pakka never fills in a dose, size or date that the doctor did not say and confirm.'],
  ['Which languages can patients use?', 'English, Hindi and Tamil today, by speaking or typing.'],
  ['Is this using real patient data?', 'Not in the demo. The demo hospital, patients and cases are fictional, and no claim is sent to any government portal.'],
];

export default async function HomePage() {
  const user = await getSessionUser();
  const synthetic = dataMode() === 'synthetic';
  const home = user ? homes[user.role] : null;

  return <main className="lp" id="main">
    <nav className="lp-nav" aria-label="Primary navigation">
      <div className="lp-wrap lp-nav-inner">
        <Link className="lp-brand" href="/">
          <span className="lp-brand-mark" aria-hidden="true">P</span>
          <span><strong>Pakka</strong><small>Voice-first hospital workflow</small></span>
        </Link>
        <div className="lp-nav-links">
          <a href="#how-it-works">How it works</a>
          <a href="#claim-desk">Claim desk</a>
          <a href="#patients">Patients</a>
          <a href="#faq">FAQ</a>
        </div>
        <div className="lp-nav-actions">
          {synthetic && <span className="lp-pill">Synthetic demo</span>}
          {user && home
            ? <Link className="lp-btn lp-btn-dark lp-btn-sm" href={home.href}>Continue to {home.label} →</Link>
            : <Link className="lp-btn lp-btn-dark lp-btn-sm" href="/login">Staff sign-in</Link>}
        </div>
      </div>
    </nav>

    {synthetic && <div className="lp-wrap"><p className="lp-demo-note" role="note">Synthetic demonstration: fictional patients and a fictional hospital. Do not enter real patient details. No claim is submitted to a government portal.</p></div>}

    <section className="lp-wrap lp-hero" aria-labelledby="landing-title">
      <div className="lp-hero-copy">
        <p className="lp-chip"><span className="lp-chip-dot" aria-hidden="true" /> For Ayushman Mitras and the doctors they ask</p>
        <h1 id="landing-title">Every missing claim detail, <em>answered by voice.</em></h1>
        <p className="lp-lead">Pakka helps Ayushman Mitras ask busy doctors focused questions, verify the words, and prepare safer, package-specific claim packs for patients.</p>
        <div className="lp-actions">
          <Link className="lp-btn lp-btn-accent" href={DEMO_CASE}>Open the synthetic demo <Icon name="arrow" /></Link>
          <a className="lp-btn lp-btn-ghost" href="#how-it-works">See how it works</a>
        </div>
        <ul className="lp-promises" aria-label="Pakka promises">
          {promises.map(([text, icon]) => <li key={text}><span className="lp-tick"><Icon name={icon} /></span>{text}</li>)}
        </ul>
      </div>

      <div className="lp-stage">
        <div className="lp-stage-glow" aria-hidden="true" />
        <div className="lp-case" role="group" aria-label="Illustrative synthetic angioplasty case preview">
          <div className="lp-case-top"><span className="lp-kicker">Illustrative case · SYN-IPD-001</span><span className="lp-kicker">7-day target</span></div>
          <div className="lp-case-person">
            <span className="lp-avatar" aria-hidden="true">R</span>
            <div><p className="lp-case-name">Ramesh</p><p className="lp-case-meta">72 years · Angioplasty · 1 stent</p></div>
            <span className="lp-status lp-status-warn">Needs review</span>
          </div>
          <div className="lp-case-window">
            <div className="lp-case-window-row"><span>Claim preparation window</span><strong>5 days left</strong></div>
            <div className="lp-bar" aria-hidden="true"><span /></div>
          </div>
          <ul className="lp-checks">
            <li className="lp-check missing"><span className="lp-check-dot" aria-hidden="true">!</span><span><strong>Stent detail</strong><small>Doctor answer needed</small></span><em>Missing</em></li>
            <li className="lp-check missing"><span className="lp-check-dot" aria-hidden="true">!</span><span><strong>Stent sticker</strong><small>Attach and review actual label</small></span><em>Missing</em></li>
            <li className="lp-check ready"><span className="lp-check-dot" aria-hidden="true">✓</span><span><strong>Discharge status</strong><small>From the confirmed record</small></span><em>Ready</em></li>
          </ul>
        </div>
        <div className="lp-float lp-float-voice" aria-hidden="true">
          <span className="lp-float-icon"><Icon name="mic" /></span>
          <span><small>Draft transcript · awaiting doctor</small><strong>“One drug-eluting stent, 3.0 by 28.”</strong></span>
        </div>
        <div className="lp-float lp-float-file" aria-hidden="true">
          <span className="lp-float-icon lp-float-icon-red"><Icon name="file" /></span>
          <span><small>Evidence rule</small><strong>Sticker stays red until reviewed</strong></span>
        </div>
      </div>
    </section>

    <section className="lp-band" aria-label="Pakka in numbers">
      <div className="lp-wrap lp-numbers">
        {numbers.map(([value, label, text]) => <div key={label}><p className="lp-number">{value}</p><p className="lp-number-label">{label}</p><p className="lp-number-text">{text}</p></div>)}
      </div>
    </section>

    <section className="lp-wrap lp-section" aria-labelledby="fixes-title">
      <div className="lp-heading lp-heading-center">
        <p className="lp-eyebrow">Why claims stall</p>
        <h2 id="fixes-title">Small gaps hold up whole claims. Pakka closes them at the source.</h2>
      </div>
      <div className="lp-fixes">
        {fixes.map(([icon, title, before, after]) => <article className="lp-fix" key={title}>
          <span className="lp-fix-icon"><Icon name={icon} /></span>
          <h3>{title}</h3>
          <p className="lp-fix-before"><span>Today</span>{before}</p>
          <p className="lp-fix-after"><span>With Pakka</span>{after}</p>
        </article>)}
      </div>
    </section>

    <section className="lp-wrap lp-section" id="how-it-works" aria-labelledby="workflow-title">
      <div className="lp-heading">
        <p className="lp-eyebrow">The missing-answer loop</p>
        <h2 id="workflow-title">One focused question. One confirmed handoff.</h2>
        <p>Pakka keeps each patient&apos;s package checklist, the doctor&apos;s words, and the required documents in the same versioned case. Ramesh is our illustrative angioplasty example, not the limit of the workflow.</p>
      </div>
      <ol className="lp-steps">
        {steps.map(([number, title, text]) => <li className="lp-step" key={number}><span className="lp-step-number">{number}</span><h3>{title}</h3><p>{text}</p></li>)}
      </ol>
    </section>

    <section className="lp-wrap lp-section lp-split" id="claim-desk" aria-labelledby="desk-title">
      <div className="lp-heading">
        <p className="lp-eyebrow">On the claim desk</p>
        <h2 id="desk-title">Every step of the case, in one honest timeline.</h2>
        <p>The Mitra sees what was asked, what the doctor confirmed, and which documents are still waiting, without phoning anyone to find out.</p>
        <ul className="lp-list">
          <li><span className="lp-tick"><Icon name="check" /></span>Versioned case: every change keeps who made it and when</li>
          <li><span className="lp-tick"><Icon name="check" /></span>Draft words are marked until the doctor confirms them</li>
          <li><span className="lp-tick"><Icon name="check" /></span>“Ready” means prepared, never “approved”</li>
        </ul>
        <Link className="lp-btn lp-btn-dark" href={DEMO_CASE}>Open the claim desk <Icon name="arrow" /></Link>
      </div>
      <div className="lp-timeline" role="group" aria-label="Illustrative case timeline with synthetic data">
        <div className="lp-timeline-head"><strong>Case timeline · SYN-IPD-001</strong><span>Synthetic</span></div>
        <ol>
          {timeline.map(([time, event, status, tone]) => <li key={time}><span className="lp-time">{time}</span><span>{event}</span><em className={`lp-status lp-status-${tone}`}>{status}</em></li>)}
        </ol>
        <p className="lp-timeline-foot"><strong>2 of 3 items ready.</strong> The claim pack waits until the sticker is reviewed.</p>
      </div>
    </section>

    <section className="lp-wrap lp-section" aria-labelledby="roles-title">
      <div className="lp-heading lp-heading-center">
        <p className="lp-eyebrow">Round 2 expansion</p>
        <h2 id="roles-title">The claim desk is the anchor. The hospital journey is the platform.</h2>
        <p>The same voice-and-verification layer carries through registration, nurse intake, doctor care plans, patient guidance and discharge.</p>
      </div>
      <div className="lp-roles">
        {roles.map(([icon, title, text, href]) => <Link className="lp-role" href={href} key={title}>
          <span className="lp-role-icon"><Icon name={icon} /></span>
          <strong>{title}</strong>
          <span>{text}</span>
          <span className="lp-role-go">Open <Icon name="arrow" /></span>
        </Link>)}
      </div>
    </section>

    <section className="lp-wrap lp-section lp-split lp-patients" id="patients" aria-label="Start">
      <div className="lp-phone" aria-hidden="true">
        <div className="lp-phone-screen">
          <p className="lp-phone-top"><span>Registration</span><span lang="hi">हिन्दी</span></p>
          <p className="lp-bubble lp-bubble-in" lang="hi">आपका नाम क्या है?</p>
          <p className="lp-bubble lp-bubble-out" lang="hi">मेरा नाम कमला देवी है</p>
          <div className="lp-phone-field"><small>Name</small><strong lang="hi">कमला देवी</strong><span className="lp-status lp-status-warn">Check</span></div>
          <div className="lp-phone-mic"><Icon name="mic" /></div>
        </div>
      </div>
      <div>
        <div className="lp-heading">
          <p className="lp-eyebrow">For patients and families</p>
          <h2>Visiting the hospital today?</h2>
          <p>Speak or type in your language. You check the words before anything is saved.</p>
        </div>
        <div className="lp-start">
          <Link className="lp-start-card" href="/h/demo-ggh/register"><span className="lp-start-icon"><Icon name="mic" /></span><span><strong>Register for today</strong><span>Answer a few questions by voice or typing, in your language. You get a token and your own sign-in.</span></span></Link>
          <Link className="lp-start-card" href={user?.role === 'patient' ? '/patient' : '/login?next=%2Fpatient'}><span className="lp-start-icon"><Icon name="clipboard" /></span><span><strong>See my visit</strong><span>Sign in with the ID and password from your registration slip: your token, care plan and steps today.</span></span></Link>
          <Link className="lp-start-card" href="/h/demo-ggh/ask"><span className="lp-start-icon"><Icon name="question" /></span><span><strong>Ask the hospital</strong><span>Where is the pharmacy? When does the OPD open? Ask by voice in your language.</span></span></Link>
          <Link className="lp-start-card" href="/board"><span className="lp-start-icon"><Icon name="hash" /></span><span><strong>Token board</strong><span>Which tokens are being called now. Token numbers only, never names.</span></span></Link>
          {synthetic && <Link className="lp-start-card" href="/phone"><span className="lp-start-icon"><Icon name="phone" /></span><span><strong>Try a phone call</strong><span>A browser simulator: hear prompts, press keys, speak or type. No phone line or SMS is used.</span></span></Link>}
        </div>
        <p className="lp-emergency">In an emergency, go to the emergency entrance or tell any staff member straight away. Do not wait for the app.</p>
      </div>
    </section>

    <section className="lp-wrap lp-section lp-faq-section" id="faq" aria-labelledby="faq-title">
      <div className="lp-heading">
        <p className="lp-eyebrow">Questions</p>
        <h2 id="faq-title">What Pakka will and won&apos;t do.</h2>
        <p>Pakka is AI-assisted and clinician-verified. These are the rules it keeps on every case.</p>
      </div>
      <div className="lp-faq">
        {faqs.map(([q, a], index) => <details key={q} open={index === 0}><summary>{q}</summary><p>{a}</p></details>)}
      </div>
    </section>

    <section className="lp-wrap" aria-labelledby="cta-title">
      <div className="lp-cta">
        <div>
          <h2 id="cta-title">Walk through Ramesh&apos;s case end to end.</h2>
          <p>Fictional hospital, fictional patients, the real workflow: gap, question, confirmed words, separate evidence.</p>
        </div>
        <Link className="lp-btn lp-btn-accent" href={DEMO_CASE}>Open the synthetic demo <Icon name="arrow" /></Link>
      </div>
    </section>

    <footer className="lp-wrap lp-footer">
      <div className="lp-footer-brand">
        <span className="lp-brand"><span className="lp-brand-mark" aria-hidden="true">P</span><strong>Pakka</strong></span>
        <p>Spoken, checked, never guessed.</p>
      </div>
      <nav aria-label="Footer">
        <div><p>Product</p><a href="#how-it-works">How it works</a><a href="#claim-desk">Claim desk</a><a href="#faq">FAQ</a></div>
        <div><p>Try it</p><Link href="/h/demo-ggh/register">Patient registration</Link><Link href="/board">Public token board</Link><Link href="/h/demo-ggh/ask">Ask the hospital desk</Link></div>
      </nav>
      <p className="lp-footer-note"><span><Icon name="globe" /> Synthetic prototype · fictional data only</span><span>AI-assisted, clinician-verified. Pakka never predicts claim approval.</span></p>
    </footer>
  </main>;
}
