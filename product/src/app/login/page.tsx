import LoginForm from './login-form';

export const metadata = { title: 'Sign in | Pakka' };

export default function LoginPage() {
  return <main className="shell narrow">
    <div className="eyebrow">Pakka · Doctors, nurses, staff and patients</div>
    <h1 className="page-title">Sign in</h1>
    <LoginForm />
    <p className="note">Staff accounts are created by your hospital&apos;s Pakka administrator. Patients get their ID and password when they register; if you forgot yours, ask the registration desk.</p>
  </main>;
}
