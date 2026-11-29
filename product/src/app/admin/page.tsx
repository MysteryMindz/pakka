import StaffGate from '@/components/StaffGate';
import AdminConsole from './admin-console';

export const metadata = { title: 'Accounts and audit | Pakka' };

export default function AdminPage() {
  return <main className="shell wide">
    <div className="eyebrow">Administrator</div>
    <h1 className="page-title">Accounts and audit</h1>
    <StaffGate roles={['admin']}><AdminConsole /></StaffGate>
  </main>;
}
