import LoginForm from './login-form';

export const metadata = { title: 'Staff sign-in | Pakka' };

export default function LoginPage() {
  return <main className="shell narrow">
    <div className="eyebrow">Pakka · Staff</div>
    <h1 className="page-title">Sign in</h1>
    <LoginForm />
    <p className="note">Accounts are created by your hospital&apos;s Pakka administrator. Patients do not sign in here: they open the link or QR code from the registration desk.</p>
  </main>;
}
