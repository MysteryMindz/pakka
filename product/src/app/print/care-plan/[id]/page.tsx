import Forbidden from '@/components/Forbidden';
import PrintDoc from '@/components/print/PrintDoc';
import { isLanguageCode } from '@/domain/languages';
import { isVisitId } from '@/lib/visit-id';
import { demoService } from '@/server/demo';
import { caseLine, patientBasics, printAccess } from '@/server/print';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Care plan printout | Pakka' };

const KIND_TITLE: Record<string, string> = { care_medicine: 'Medicines', care_test: 'Tests', care_warning: 'Warnings', care_avoid: 'Avoid', care_followup: 'Next visit' };

/** The published care plan for the patient's file: the English lines (the instruction) and, in the demo, the draft line in the patient's language. */
export default async function CarePlanPrint({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isVisitId(id)) return <Forbidden />;
  const context = await printAccess('care_plan', `/print/care-plan/${id}`, id);
  if (!context) return <Forbidden />;
  const basics = patientBasics(id);
  const language = basics?.language && isLanguageCode(basics.language) ? basics.language : 'en';
  let view: ReturnType<ReturnType<typeof demoService>['carePlan']> | null = null;
  try { view = demoService().carePlan(id, language, 'patient'); } catch { view = null; }
  const lines = view?.playback.status === 'current' ? view.playback.lines : [];
  const groups = Object.keys(KIND_TITLE).map(kind => ({ kind, lines: lines.filter(line => line.kind === kind) })).filter(group => group.lines.length);

  return <PrintDoc context={context} title="Care plan" subtitle="Only items the doctor confirmed and published." caseLine={caseLine(id)}>
    {!view ? <p className="print-empty">Visit not found.</p>
      : !lines.length ? <p className="print-empty">{view.playback.status === 'stale' ? 'The care plan changed after it was published. Publish it again before printing.' : 'No care plan has been published for this visit yet.'}</p>
      : groups.map(group => <section key={group.kind}>
        <h2>{KIND_TITLE[group.kind]}</h2>
        <ol>{group.lines.map(line => <li key={line.factId}>
          {line.text}
          {line.draft && <span className="print-draft" lang={line.draft.language}>{line.draft.text} <small>(draft in the patient’s language, not yet checked by a clinician; the English line is the instruction)</small></span>}
        </li>)}</ol>
      </section>)}
    {view?.playback.notice && lines.length > 0 && <p className="print-note">{view.playback.notice}</p>}
    <div className="print-sign"><div>Doctor’s signature and stamp</div><div>Patient / attendant: I have understood this plan</div></div>
  </PrintDoc>;
}
