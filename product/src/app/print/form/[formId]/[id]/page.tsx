import Forbidden from '@/components/Forbidden';
import PrintDoc from '@/components/print/PrintDoc';
import { formTemplate } from '@/domain/forms';
import { isVisitId } from '@/lib/visit-id';
import { formView } from '@/server/form-service';
import { caseLine, printAccess } from '@/server/print';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Form printout | Pakka' };

const STATUS: Record<string, string> = { not_started: 'Not started', in_progress: 'In progress', complete: 'Complete', reviewed: 'Reviewed' };
const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });

/** The filled form for the paper file: every answer with the patient's own words, the spoken consent and its witness. */
export default async function FormPrint({ params }: { params: Promise<{ formId: string; id: string }> }) {
  const { formId, id } = await params;
  const template = formTemplate(formId);
  if (!isVisitId(id) || !template) return <Forbidden />;
  const context = await printAccess('form', `/print/form/${formId}/${id}`, id);
  if (!context) return <Forbidden />;
  const view = formView(template, id);
  const answers = { ...view.prefill, ...(view.record?.answers ?? {}) };
  const consent = view.record?.consent ?? null;
  return <PrintDoc context={context} title={template.title.en.replace(/^Your\s+(\w)/, (_, first: string) => first.toUpperCase())} subtitle={`Status: ${STATUS[view.status] ?? view.status}${view.record ? ` · revision ${view.record.revision}` : ''}`} caseLine={caseLine(id)}>
    {template.sections.map(section => <section key={section.id}>
      <h2>{section.title.en}{view.record?.confirmedSections.includes(section.id) ? ' ✓' : ''}</h2>
      <table><tbody>{section.fields.map(field => {
        const answer = answers[field.id];
        return <tr key={field.id}><th style={{ width: '32%' }}>{field.label.en}</th>
          <td>{!answer ? <span className="print-empty">Not answered</span> : answer.status === 'not_known' ? <strong>Not known (staff to check)</strong> : answer.value}
            {answer?.exactText && answer.exactText !== answer.value && <div className="print-note">Said: “{answer.exactText}” ({answer.source})</div>}</td></tr>;
      })}</tbody></table>
    </section>)}
    {template.consent && <section>
      <h2>Consent</h2>
      {!consent ? <p className="print-empty">Consent not recorded.</p> : <table><tbody>
        <tr><th style={{ width: '32%' }}>Decision</th><td><strong>{consent.decision === 'agreed' ? 'Agreed' : 'Declined'}</strong></td></tr>
        <tr><th>Words as said</th><td lang={consent.language}>“{consent.words}”{consent.machineTranslation && <div className="print-note">Machine translation: {consent.machineTranslation}</div>}</td></tr>
        <tr><th>Given by</th><td>{consent.consenter === 'patient' ? 'Patient' : `${consent.representative?.name ?? 'Representative'} (${consent.representative?.relationship ?? ''})`}{consent.interpreter ? `, interpreter ${consent.interpreter}` : ''}</td></tr>
        <tr><th>Recorded</th><td>{when(consent.recordedAt)} by {consent.recordedBy.name}</td></tr>
        <tr><th>Witness</th><td>{consent.witness ? `${consent.witness.name} (${consent.witness.role}), ${when(consent.witness.at)}` : <span className="print-empty">Not yet witnessed</span>}</td></tr>
      </tbody></table>}
    </section>}
    <div className="print-sign"><div>Patient / representative</div><div>Staff witness</div></div>
  </PrintDoc>;
}
