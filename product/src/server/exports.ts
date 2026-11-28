import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { currentFact } from '../domain/commands';
import { demoAngioplastyRule } from '../domain/claims';
import type { VisitSnapshot } from './store';

export function buildClaimPackLines(snapshot: VisitSnapshot): string[] {
  const acknowledgment = snapshot.acknowledgment;
  const fact = currentFact(snapshot.encounter, demoAngioplastyRule.implantFactId);
  const label = snapshot.attachments.find(item => item.id === demoAngioplastyRule.documentId);
  if (!acknowledgment || !fact || !label?.reviewedValue) throw new Error('Incomplete prepared record');
  return [
    'SYNTHETIC DEMONSTRATION - NOT FOR GOVERNMENT SUBMISSION',
    `Case: ${snapshot.encounter.id}`,
    `Episode: ${snapshot.encounter.kind}`,
    `Package: ${demoAngioplastyRule.label}`,
    `Record revision at generation: ${snapshot.encounter.revision}`,
    `Doctor acknowledgment revision: ${acknowledgment.revision}`,
    `Checklist version: ${acknowledgment.ruleVersion}`,
    `Checklist source: ${demoAngioplastyRule.source}`,
    `Demo doctor-confirmed stent size: ${fact.value}`,
    `Doctor's source words: ${fact.source.exactText ?? 'Source words unavailable'}`,
    `Stent label file: ${label.name}`,
    `Stent label SHA-256: ${label.sha256}`,
    `Size manually reviewed from label: ${label.reviewedValue}`,
    `Document reviewer: ${label.reviewedBy ?? 'Unrecorded'} (synthetic demo name)`,
    `Clinician acknowledgment: ${acknowledgment.typedName} / ${acknowledgment.registration} (synthetic, identity unverified)`,
    `Acknowledged at: ${acknowledgment.at}`,
    'This pack records local preparation checks. It does not submit a claim or promise approval.',
    'Automated checks, clinician-acknowledged (synthetic demo only)'
  ];
}

function pdfSafe(value: string): string {
  const normalized = value.replace(/×/g, 'x').replace(/[\u2010-\u2015]/g, '-').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"');
  if (/[^\x20-\x7e]/.test(normalized)) throw new Error('Demo PDF font cannot render this script without losing the exact source words');
  return normalized;
}

function wrappedWords(value: string, font: PDFFont, size: number, width: number): string[] {
  const words = pdfSafe(value).split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) <= width) current = candidate;
    else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function footer(page: PDFPage, font: PDFFont, pageNumber: number) {
  page.drawLine({ start: { x: 48, y: 55 }, end: { x: 547, y: 55 }, thickness: 0.7, color: rgb(0.75, 0.82, 0.78) });
  page.drawText('Pakka | Synthetic prepared record | Automated checks, demo acknowledgment', { x: 48, y: 40, size: 8, font, color: rgb(0.25, 0.35, 0.32) });
  page.drawText(`Page ${pageNumber}`, { x: 510, y: 40, size: 8, font });
}

export async function buildClaimPackPdf(snapshot: VisitSnapshot): Promise<Uint8Array> {
  const acknowledgment = snapshot.acknowledgment;
  if (!acknowledgment) throw new Error('Doctor acknowledgment required');
  const pdf = await PDFDocument.create();
  pdf.setTitle('Pakka synthetic prepared claim pack');
  pdf.setSubject(`Synthetic Pakka claim pack revision ${acknowledgment.revision}`);
  pdf.setCreator('Pakka synthetic demonstration');
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const pages: PDFPage[] = [];
  let page = pdf.addPage([595, 842]);
  pages.push(page);
  let y = 790;
  page.drawText('Pakka', { x: 48, y, size: 24, font: bold, color: rgb(0.07, 0.30, 0.23) });
  y -= 27;
  page.drawText('Prepared claim record', { x: 48, y, size: 14, font: bold });
  y -= 28;

  for (const [index, line] of buildClaimPackLines(snapshot).entries()) {
    const font = index === 0 || index === 17 ? bold : regular;
    const size = 10;
    for (const segment of wrappedWords(line, font, size, 490)) {
      if (y < 80) {
        page = pdf.addPage([595, 842]); pages.push(page); y = 790;
      }
      page.drawText(segment, { x: 48, y, size, font, color: index === 0 ? rgb(0.65, 0.14, 0.14) : rgb(0.12, 0.19, 0.17) });
      y -= 15;
    }
    y -= 7;
  }
  pages.forEach((item, index) => footer(item, regular, index + 1));
  return pdf.save();
}
