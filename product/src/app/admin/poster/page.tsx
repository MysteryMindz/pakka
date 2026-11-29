import { headers } from 'next/headers';
import Link from 'next/link';
import Forbidden from '@/components/Forbidden';
import StaffGate from '@/components/StaffGate';
import { packFor } from '@/domain/language-packs';
import { languageCodes, languageInfo } from '@/domain/languages';
import { addressFromRequest } from '@/domain/poster';
import { guardPage } from '@/lib/page-guard';
import { dataMode } from '@/server/config';
import PosterMaker, { type PosterLanguage } from './poster';

export const metadata = { title: 'Entrance QR poster | Pakka' };

export default async function PosterPage() {
  if (!(await guardPage(['admin'], '/admin/poster')).allowed) return <Forbidden />;
  const configured = process.env.PAKKA_PUBLIC_URL?.trim() || null;
  const initialAddress = configured ?? addressFromRequest(await headers());
  const languages: PosterLanguage[] = languageCodes.map(code => {
    const pack = packFor(code);
    return { code, nativeName: languageInfo[code].nativeName, name: languageInfo[code].name, draft: pack.status !== 'reviewed',
      title: pack.ui.posterTitle, scan: pack.ui.posterScan, help: pack.ui.posterHelp, demo: pack.ui.demoBanner };
  });
  return <main className="shell wide">
    <div className="eyebrow no-print">Administrator</div>
    <h1 className="page-title no-print">Entrance QR poster</h1>
    <StaffGate roles={['admin']}>
      <PosterMaker initialAddress={initialAddress} fromSetting={configured !== null} languages={languages}
        synthetic={dataMode() === 'synthetic'} />
    </StaffGate>
    <p className="note no-print">Patients scan the poster with their phone camera. It opens voice registration on their phone; at the end they are
      signed in and their patient ID and password stay on their screen. <Link href="/admin">Back to accounts and audit</Link></p>
  </main>;
}
