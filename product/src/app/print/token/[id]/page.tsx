import Forbidden from '@/components/Forbidden';
import PrintDoc from '@/components/print/PrintDoc';
import { isVisitId } from '@/lib/visit-id';
import { printAccess } from '@/server/print';
import { registrationService } from '@/server/registration-demo';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Token slip | Pakka' };

/** A slip to hand the patient: token, department, room and the way there. No name and no password are printed. */
export default async function TokenPrint({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isVisitId(id)) return <Forbidden />;
  const context = await printAccess('token', `/print/token/${id}`, id);
  if (!context) return <Forbidden />;
  const status = registrationService().tokenStatus(id);
  return <PrintDoc context={context} title="Token slip" caseLine={status?.day ?? undefined}>
    {!status ? <p className="print-empty">No registration for this visit.</p> : <div className="print-token">
      <p>{status.department}</p>
      <p className="print-token-number">{status.token}</p>
      <p className="print-token-room">{status.roomDetails?.name.text ?? status.room}{status.roomDetails?.floor ? `, ${/floor/i.test(status.roomDetails.floor) ? status.roomDetails.floor : `floor ${status.roomDetails.floor}`}` : ''}</p>
      {status.roomDetails?.directions.text && <p>{status.roomDetails.directions.text}</p>}
      {status.status === 'waiting' && <p>{status.peopleAhead === 0 ? 'You are next.' : `People ahead of you: ${status.peopleAhead}${status.estimate?.minutes ? ` · about ${status.estimate.minutes} minutes` : ''}`}</p>}
      <p className="print-note">Watch the token board. Your token number is called; your name is never shown. In an emergency, tell any staff member at once.</p>
    </div>}
  </PrintDoc>;
}
