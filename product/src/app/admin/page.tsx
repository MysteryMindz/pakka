import PrintMenu from '@/components/print/PrintMenu';
import Link from 'next/link';
import Forbidden from '@/components/Forbidden';
import Icon from '@/components/Icon';
import PageHeader from '@/components/PageHeader';
import StaffGate from '@/components/StaffGate';
import { guardPage } from '@/lib/page-guard';
import AdminConsole from './admin-console';

export const metadata = { title: 'Accounts and audit | Pakka' };

export default async function AdminPage() {
  if (!(await guardPage(['admin'], '/admin')).allowed) return <Forbidden />;
  return <main className="shell wide">
    <PageHeader eyebrow="Administrator" title="Accounts and audit"
      lead="Staff accounts, the hospital’s published content, who opened which record, and erasing a visit."
      actions={<><Link className="ui-button secondary" href="/admin/poster"><Icon name="qr" />Print the entrance QR poster</Link>
        <PrintMenu items={[{ href: '/print/audit', label: 'Print the audit log' }]} /></>} />
    <StaffGate roles={['admin']}><AdminConsole /></StaffGate>
  </main>;
}
