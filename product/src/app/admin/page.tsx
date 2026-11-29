import Link from 'next/link';
import Forbidden from '@/components/Forbidden';
import StaffGate from '@/components/StaffGate';
import { guardPage } from '@/lib/page-guard';
import AdminConsole from './admin-console';

export const metadata = { title: 'Accounts and audit | Pakka' };

export default async function AdminPage() {
  if (!(await guardPage(['admin'], '/admin')).allowed) return <Forbidden />;
  return <main className="shell wide">
    <div className="eyebrow">Administrator</div>
    <h1 className="page-title">Accounts and audit</h1>
    <StaffGate roles={['admin']}><AdminConsole /></StaffGate>
    <p className="note"><Link href="/admin/poster">Print the entrance QR poster</Link> for registration on patients&rsquo; own phones.</p>
  </main>;
}
