// The frame every printout shares: hospital, title, case and token, who printed it and when, and a confidentiality
// footer. On screen a toolbar offers Print and Back; on paper only the document shows.
import type { ReactNode } from 'react';
import type { PrintContext } from '@/server/print';
import PrintToolbar from './PrintToolbar';
import './print.css';

export default function PrintDoc({ context, title, subtitle, caseLine, children }: {
  context: PrintContext; title: string; subtitle?: string; caseLine?: ReactNode; children: ReactNode;
}) {
  return <div className="print-page">
    <PrintToolbar />
    <article className="print-doc">
      <header className="print-head">
        <div>
          <p className="print-hospital">{context.hospital}</p>
          <h1>{title}</h1>
          {subtitle && <p className="print-subtitle">{subtitle}</p>}
        </div>
        <div className="print-meta">
          {caseLine && <p className="print-case">{caseLine}</p>}
          <p>Printed by {context.user.name} ({context.user.role})</p>
          <p>{context.printedAt}</p>
        </div>
      </header>
      {context.synthetic && <p className="print-synthetic">SYNTHETIC DEMO: fictional patient and hospital. Not a medical record.</p>}
      <div className="print-body">{children}</div>
      <footer className="print-foot">
        <span>Confidential: contains patient information. Keep it in the patient’s file or shred it.</span>
        <span>Printed from Pakka</span>
      </footer>
    </article>
  </div>;
}
