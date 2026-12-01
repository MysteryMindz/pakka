import Link from 'next/link';
import { getSessionUser } from '@/server/auth';
import { dataMode } from '@/server/config';
import LandingMotion, { SplitWords } from '@/components/landing/LandingMotion';
import RippleField from '@/components/landing/RippleField';
import RoleNetwork, { type RoleNode } from '@/components/landing/RoleNetwork';
import LandingMenu from '@/components/landing/LandingMenu';
import TypedQuote from '@/components/landing/TypedQuote';
import VoiceHelix from '@/components/landing/VoiceHelix';
import './landing.css';
import './landing-motion.css';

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

/** The voice agent, by who uses it: the network's people and what each can do by voice. */
const network: RoleNode[] = [
  { id: 'patient', label: 'Patient', native: 'मरीज़ · நோயாளி', x: 0.14, y: 0.2, says: 'मेरा नाम कमला देवी है, उम्र छियासठ',
    can: ['Registers hands-free in English, Hindi or Tamil', 'Fills the admission form by voice and asks “what does this mean?”', 'Hears medicine reminders and says “le li”'] },
  { id: 'nurse', label: 'Nurse', native: 'नर्स · செவிலியர்', x: 0.86, y: 0.18, says: 'BP 150 by 95 for IPD-002 and tell the doctor',
    can: ['Speaks vitals; urgent readings alert the doctor', 'Hears new urgent alerts read aloud', '“Remind me in 30 minutes to recheck BP”'] },
  { id: 'doctor', label: 'Doctor', native: 'डॉक्टर · மருத்துவர்', x: 0.88, y: 0.8, says: 'Start rounds',
    can: ['Voice ward rounds: “next”, “repeat”, “open”', 'Dictates the care plan; every dose is checked', 'Bedside interpreter, translations approved first'] },
  { id: 'mitra', label: 'Ayushman Mitra', native: 'मित्र · மித்ரா', x: 0.12, y: 0.8, says: 'IPD-001 mein kya missing hai?',
    can: ['Asks what a claim is missing, in Hinglish', 'Sends the doctor one focused question by voice', 'Calls the next token; the board announces it in three languages'] },
  { id: 'home', label: 'At home', native: 'घर पर · வீட்டில்', x: 0.5, y: 0.11, says: 'थोड़ा बुखार है',
    can: ['A follow-up call asks three questions in their language', 'Danger words alert the nurse straight away', 'A summary task reaches the treating doctor'] },
];

const agent: [string, string, string[]][] = [
  ['Talk naturally', 'It keeps up with how people really speak.', ['Remembers the case: “send that to the nurse”', 'Several requests in one breath', '“Make it urgent”, “95 nahi, 85”, “same for IPD-002”', 'Case ids said as words: “ai pee dee one”', 'English, Hindi, Hinglish, Tamil and Tanglish']],
  ['Hands-free, still safe', 'Pakka prepares; a person decides.', ['Reads the card back and listens for “haan” or “no”', 'Alt+P talks from any screen', 'Talk over Pakka to interrupt it', 'Never marks a document received by voice', 'Never fills a patient’s answers']],
  ['Speaks first', 'It tells you when something needs a person.', ['Urgent alerts read aloud to nurses', 'Reminders spoken when they fall due', 'Token calls announced in three languages', 'Follow-up calls after discharge', 'Medicine-time reminders for patients']],
  ['Knows the record', 'Answers come from the hospital’s own data.', ['“Read my tasks”, “any urgent alerts?”', '“Where is Sunita Sharma?”', '“Which patients have SpO2 below 92?”', '“Handover bana do”: a shift handover', 'Voice log and measured impact']],
];

/** What Pakka is, in three plain points. */
const pillars: [IconName, string, string][] = [
  ['mic', 'Speak, don’t type', 'Patients, nurses and doctors talk to Pakka in English, Hindi or Tamil. It fills the forms, tasks and records from their words.'],
  ['check', 'Every word is checked', 'Pakka shows exactly what it heard and what it will save. Doubtful answers stay empty and are asked again, never guessed.'],
  ['shield', 'A person always decides', 'Pakka prepares; staff confirm with a tap or a spoken “haan”. It never diagnoses, signs off a claim or predicts approval.'],
];

/** Why a hospital needs it: real problems at an Indian government hospital, each with the screen that solves it. */
const whys: { problem: string; title: string; text: string; points: string[]; image: string; alt: string; tag: string }[] = [
  { problem: 'Forms in a language the patient can’t read', title: 'Patients register by speaking their own language',
    text: 'A long queue, a form in English, and a helper filling it in for them. With Pakka the patient answers by voice in Hindi or Tamil on the kiosk or their own phone, and sees every answer before the token is issued.',
    points: ['Hands-free: Pakka reads each question and listens', 'Numbers said as words are understood: “बावन” → 52', 'Danger words alert the nurse at once'],
    image: '/landing/register-hindi.png', alt: 'Voice registration in Hindi with the form filling in as the patient speaks', tag: 'Registration' },
  { problem: 'Doctors have no time to type, and one wrong dose is dangerous', title: 'Doctors dictate; Pakka checks every medicine and number',
    text: 'Between patients there is no time for typing. The doctor speaks the plan; Pakka turns it into medicines, tests and warnings and highlights every name, dose and number against the doctor’s own words.',
    points: ['Nothing is saved until the doctor confirms', 'A changed record makes the old plan stale', 'Works with Wispr Flow dictation'],
    image: '/landing/doctor-dose-guard.png', alt: 'Dictated care plan with every medicine name and number highlighted against the doctor’s words', tag: 'Doctor' },
  { problem: 'Patients forget what the doctor said', title: 'A care plan the patient can listen to',
    text: 'A rushed explanation and a handwritten slip are easy to forget. The confirmed plan becomes medicine cards with morning, afternoon and night, and a Listen button, in the patient’s language.',
    points: ['Only confirmed and published items reach the patient', 'Medicine reminders: say “le li” when taken', 'Teach-back: the patient repeats it in their words'],
    image: '/landing/patient-care-plan.png', alt: 'Patient care plan with medicine cards and Listen buttons', tag: 'Patient' },
  { problem: 'Nurses’ hands are busy', title: 'Vitals and handoffs by voice',
    text: 'Gloves on, a patient in front of them, no keyboard nearby. The nurse says “BP 150 by 95, SpO2 89”; Pakka checks the readings, and an urgent one alerts the doctor straight away.',
    points: ['Readings labelled against usual ranges, never a diagnosis', '“Tell the doctor” becomes a task in the same breath', 'Urgent alerts are read aloud'],
    image: '/landing/nurse-vitals.png', alt: 'Nurse vitals screen with readings labelled and an urgent reading flagged', tag: 'Nurse' },
  { problem: 'Claims stall over one missing detail', title: 'The Ayushman claim desk asks the right question',
    text: 'One stent size or one missing sticker can hold up a whole claim for days. Pakka shows exactly what the package still needs, asks the doctor one focused question, and keeps documents separate from spoken words.',
    points: ['A spoken mention never counts as a document', '“Ready” means prepared, never “approved”', 'The claim pack is built from the confirmed record'],
    image: '/landing/claim-desk.png', alt: 'Claim desk checklist showing which items are ready and which are missing', tag: 'Ayushman Mitra' },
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
    <LandingMotion />
    <nav className="lp-nav" aria-label="Primary navigation">
      <div className="lp-wrap lp-nav-inner">
        <Link className="lp-brand" href="/">
          <span className="lp-brand-mark" aria-hidden="true">P</span>
          <span><strong>Pakka</strong><small>Voice-first hospital workflow</small></span>
        </Link>
        <LandingMenu links={[{ href: '#what', label: 'What is Pakka' }, { href: '#why', label: 'Why Pakka' }, { href: '#voice-agent', label: 'Voice agent' },
          { href: '#how-it-works', label: 'How it works' }, { href: '#patients', label: 'Patients' }, { href: '#faq', label: 'FAQ' }]} />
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
        <h1 id="landing-title" className="lp-hero-title"><SplitWords text="Every missing claim detail," /> <em><SplitWords text="answered by voice." /></em></h1>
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
        <div className="lp-stage-glow" aria-hidden="true"><VoiceHelix className="lp-helix" centerX={0.13} /></div>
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
        <div className="lp-float lp-float-voice" aria-hidden="true" data-parallax="-0.08">
          <span className="lp-float-icon lp-mic-live"><Icon name="mic" /></span>
          <span><small>Draft transcript · awaiting doctor <span className="lp-mini-wave"><i /><i /><i /><i /></span></small><TypedQuote text="“One drug-eluting stent, 3.0 by 28.”" /></span>
        </div>
        <div className="lp-float lp-float-file" aria-hidden="true" data-parallax="0.06">
          <span className="lp-float-icon lp-float-icon-red"><Icon name="file" /></span>
          <span><small>Evidence rule</small><strong>Sticker stays red until reviewed</strong></span>
        </div>
      </div>
    </section>

    <section className="lp-wrap lp-section lp-what" id="what" aria-labelledby="what-title">
      <div className="lp-what-grid">
        <div className="lp-heading">
          <p className="lp-eyebrow">What is Pakka?</p>
          <h2 id="what-title" data-split><SplitWords text="A voice assistant for the whole hospital." /></h2>
          <p data-reveal>Pakka (“पक्का”, sure) lets everyone in a hospital work by speaking instead of typing: patients register and fill forms, nurses record vitals,
            doctors dictate care plans, and the Ayushman Mitra prepares claims. It understands English, Hindi and Tamil, and it double-checks every word before anything is saved.</p>
        </div>
        <ul className="lp-pillars" data-reveal>
          {pillars.map(([icon, title, text]) => <li key={title} data-stagger><span className="lp-pillar-icon"><Icon name={icon} /></span><div><strong>{title}</strong><p>{text}</p></div></li>)}
        </ul>
      </div>
    </section>

    <section className="lp-wrap lp-section lp-why" id="why" aria-labelledby="why-title">
      <div className="lp-heading lp-heading-center">
        <p className="lp-eyebrow">Why Pakka?</p>
        <h2 id="why-title" data-split><SplitWords text="Five everyday problems. One voice." /></h2>
        <p data-reveal>Every screen below is from the working demo.</p>
      </div>
      <div className="lp-why-rows">
        {whys.map((why, index) => <article className={`lp-why-row${index % 2 ? ' is-flipped' : ''}`} key={why.title} data-reveal>
          <figure className="lp-shot" data-stagger>
            <div className="lp-shot-bar" aria-hidden="true"><i /><i /><i /><span>{why.tag}</span></div>
            <img src={why.image} alt={why.alt} width={1280} height={860} loading="lazy" decoding="async" />
          </figure>
          <div className="lp-why-copy" data-stagger>
            <p className="lp-why-problem"><span aria-hidden="true">✕</span> {why.problem}</p>
            <h3>{why.title}</h3>
            <p>{why.text}</p>
            <ul>{why.points.map(point => <li key={point}><span className="lp-tick"><Icon name="check" /></span>{point}</li>)}</ul>
          </div>
        </article>)}
      </div>
    </section>

    <section className="lp-band" aria-label="Pakka in numbers">
      <div className="lp-wrap lp-numbers">
        {numbers.map(([value, label, text]) => <div key={label} data-reveal><p className="lp-number" data-count={value}>{value}</p><p className="lp-number-label">{label}</p><p className="lp-number-text">{text}</p></div>)}
      </div>
    </section>

    <div className="lp-marquee" aria-hidden="true">
      <div className="lp-marquee-track">{Array.from({ length: 2 }, (_, copy) => <span key={copy}>
        Hello <i>·</i> नमस्ते <i>·</i> வணக்கம் <i>·</i> haan, bhejo <i>·</i> சரி, அனுப்பு <i>·</i> send it <i>·</i> agla patient <i>·</i> அடுத்து <i>·</i> next <i>·</i> ले ली <i>·</i> எடுத்தேன் <i>·</i> took it <i>·</i>{' '}
      </span>)}</div>
    </div>

    <section className="lp-wrap lp-section lp-agent" id="voice-agent" aria-labelledby="agent-title">
      <div className="lp-heading lp-heading-center">
        <p className="lp-eyebrow">The Pakka voice agent</p>
        <h2 id="agent-title" data-split><SplitWords text="One voice agent. Every role. Three languages." /></h2>
        <p data-reveal>Patients, nurses, doctors and the Ayushman Mitra all talk to the same agent. It answers from the record, prepares the change, and waits for a spoken “haan” or a tap.</p>
      </div>
      <RoleNetwork nodes={network} />
      <div className="lp-agent-grid" data-reveal>
        {agent.map(([title, lead, items]) => <article className="lp-agent-card" key={title} data-stagger>
          <h3>{title}</h3><p>{lead}</p>
          <ul>{items.map(item => <li key={item}><span className="lp-tick"><Icon name="check" /></span>{item}</li>)}</ul>
        </article>)}
      </div>
    </section>

    <section className="lp-wrap lp-section" aria-labelledby="fixes-title">
      <div className="lp-heading lp-heading-center">
        <p className="lp-eyebrow">Why claims stall</p>
        <h2 id="fixes-title">Small gaps hold up whole claims. Pakka closes them at the source.</h2>
      </div>
      <div className="lp-fixes" data-reveal>
        {fixes.map(([icon, title, before, after]) => <article className="lp-fix" key={title} data-stagger>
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
      <ol className="lp-steps" data-scrub data-reveal>
        <li className="lp-steps-line" aria-hidden="true" />
        {steps.map(([number, title, text]) => <li className="lp-step" key={number} data-stagger><span className="lp-step-number">{number}</span><h3>{title}</h3><p>{text}</p></li>)}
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
      <div className="lp-timeline" data-reveal role="group" aria-label="Illustrative case timeline with synthetic data">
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
      <div className="lp-roles" data-reveal>
        {roles.map(([icon, title, text, href]) => <Link className="lp-role" href={href} key={title} data-stagger>
          <span className="lp-role-icon"><Icon name={icon} /></span>
          <strong>{title}</strong>
          <span>{text}</span>
          <span className="lp-role-go">Open <Icon name="arrow" /></span>
        </Link>)}
      </div>
    </section>

    <section className="lp-wrap lp-section lp-split lp-patients" id="patients" aria-label="Start">
      <div className="lp-phone" aria-hidden="true" data-parallax="-0.05">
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
      <div className="lp-faq" data-reveal>
        {faqs.map(([q, a], index) => <details key={q} open={index === 0}><summary>{q}</summary><p>{a}</p></details>)}
      </div>
    </section>

    <section className="lp-wrap" aria-labelledby="cta-title">
      <div className="lp-cta">
        <RippleField className="lp-ripple" />
        <p className="lp-ripple-hint" aria-hidden="true">≈ move to make a ripple</p>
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
