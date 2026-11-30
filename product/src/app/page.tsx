import Link from 'next/link';
import HospitalName from '@/components/HospitalName';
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

export default async function HomePage() {
  const user = await getSessionUser();
  const synthetic = dataMode() === 'synthetic';
  const home = user ? homes[user.role] : null;

  return <main className="shell home" id="main">
    <div className="eyebrow"><HospitalName fallback="Pakka" /></div>
    <h1 className="page-title">Pakka</h1>
    <p className="lead">Speak in your own language. Every answer is shown to you before it is saved, and your doctor checks everything before you hear it.</p>
    {synthetic && <p className="demo-banner" role="note">Synthetic demonstration: fictional patients and a fictional hospital. Do not enter real patient details.</p>}

    {user && home && <section className="panel home-continue" aria-label="Signed in">
      <p>Signed in as <strong>{user.name}</strong>.</p>
      <Link className="home-action primary" href={home.href}>Continue to {home.label} →</Link>
    </section>}

    <section className="home-grid" aria-label="Start">
      <Link className="home-card" href="/h/demo-ggh/register">
        <span className="home-icon" aria-hidden="true">🎤</span>
        <strong>Register for today</strong>
        <span>Answer a few questions by voice or typing, in your language. You get a token and your own sign-in.</span>
      </Link>
      <Link className="home-card" href={user?.role === 'patient' ? '/patient' : '/login?next=%2Fpatient'}>
        <span className="home-icon" aria-hidden="true">📋</span>
        <strong>See my visit</strong>
        <span>Sign in with the ID and password from your registration slip: your token, your care plan and your steps today.</span>
      </Link>
      <Link className="home-card" href="/h/demo-ggh/ask">
        <span className="home-icon" aria-hidden="true">❓</span>
        <strong>Ask the hospital</strong>
        <span>Where is the pharmacy? When does the OPD open? Ask by voice in your language.</span>
      </Link>
      <Link className="home-card" href="/board">
        <span className="home-icon" aria-hidden="true">🔢</span>
        <strong>Token board</strong>
        <span>Which tokens are being called now. Token numbers only, never names.</span>
      </Link>
      {synthetic && <Link className="home-card" href="/phone">
        <span className="home-icon" aria-hidden="true">☎</span>
        <strong>Try a phone call</strong>
        <span>Use a browser simulator to hear prompts, press keypad answers and speak or type registration details. No phone line or SMS is used.</span>
      </Link>}
    </section>

    <section className="panel home-staff" aria-label="Hospital staff">
      <h2>Hospital staff</h2>
      <p>Doctors, nurses, the registration desk and administrators sign in to see their own screens.</p>
      <Link className="home-action" href="/login">Staff sign-in</Link>
    </section>

    <p className="note">In an emergency, go to the emergency entrance or tell any staff member straight away. Do not wait for the app.</p>
  </main>;
}
