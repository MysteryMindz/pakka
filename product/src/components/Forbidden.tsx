import Link from 'next/link';

export default function Forbidden() {
  return <main className="shell narrow">
    <h1 className="page-title">No access</h1>
    <section className="panel" role="alert">
      <p>You don&apos;t have access to this page. It belongs to a different role, or to a different patient.</p>
      <p><Link href="/login">Sign in as someone else</Link> · <Link href="/">Home</Link></p>
    </section>
  </main>;
}
