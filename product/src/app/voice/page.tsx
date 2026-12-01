import Forbidden from '@/components/Forbidden';
import PageHeader from '@/components/PageHeader';
import StaffGate from '@/components/StaffGate';
import { guardPage } from '@/lib/page-guard';
import VoiceLog from './voice-log';

export const metadata = { title: 'Voice log and impact | Pakka' };

export default async function VoicePage() {
  if (!(await guardPage(['doctor', 'nurse', 'desk', 'admin'], '/voice')).allowed) return <Forbidden />;
  return <main className="shell wide">
    <PageHeader eyebrow="Voice agent" title="Voice log and impact"
      lead="Every request to the Pakka assistant: what was heard, what Pakka prepared, and who confirmed it, by voice or by tap. The numbers are measured, never estimated." />
    <StaffGate roles={['doctor', 'nurse', 'desk', 'admin']}><VoiceLog /></StaffGate>
  </main>;
}
