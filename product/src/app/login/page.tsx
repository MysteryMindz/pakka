import LoginForm from './login-form';

export const metadata = { title: 'Sign in | Pakka' };

export default function LoginPage() {
  return <main className="shell narrow">
    <div className="eyebrow">Pakka · Doctors, nurses, staff and patients</div>
    <LoginForm />
  </main>;
}
