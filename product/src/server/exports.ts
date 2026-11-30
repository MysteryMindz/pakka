import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { currentFact } from '../domain/commands';
import type { ClaimRule } from '../domain/claim-rules';
import type { VisitSnapshot } from './store';

/** One line per fact and per reviewed document field, for whichever package the case uses. */
export function buildClaimPackLines(snapshot: VisitSnapshot, rule: ClaimRule): string[] {
  const acknowledgment = snapshot.acknowledgment;
  if (!acknowledgment) throw new Error('Incomplete prepared record');
  const factLines = rule.clinicalFacts.flatMap(definition => {
    const fact = currentFact(snapshot.encounter, definition.id);
    if (!fact || fact.status !== 'confirmed') throw new Error('Incomplete prepared record');
    return [`Demo ${definition.label.charAt(0).toLowerCase()}${definition.label.slice(1)}: ${fact.value}`,
      `Doctor's source words: ${fact.source.exactText ?? 'Source words unavailable'}`];
  });
  const documentLines = rule.documents.flatMap(definition => {
    const file = snapshot.attachments.find(item => item.id === definition.id);
    if (!file) throw new Error('Incomplete prepared record');
    const reviews = definition.reviewFields.map(field => {
      const review = file.reviewFields?.[field.id]
        ?? (definition.reviewFields.length === 1 && file.reviewedValue ? { value: file.reviewedValue } : null);
      if (!review) throw new Error('Incomplete prepared record');
      return `${field.label} (manually reviewed): ${review.value}`;
    });
    const name = definition.name.charAt(0).toUpperCase() + definition.name.slice(1);
    return [`${name} file: ${file.name}`, `${name} SHA-256: ${file.sha256}`, ...reviews,
      `Document reviewer: ${file.reviewedBy ?? 'Unrecorded'} (synthetic demo name)`];
  });
  return [
    'SYNTHETIC DEMONSTRATION - NOT FOR GOVERNMENT SUBMISSION',
    `Case: ${snapshot.encounter.id}`,
    `Episode: ${snapshot.encounter.kind}`,
    `Package: ${rule.label}`,
    `Record revision at generation: ${snapshot.encounter.revision}`,
    `Doctor acknowledgment revision: ${acknowledgment.revision}`,
    `Checklist version: ${acknowledgment.ruleVersion}`,
    `Checklist source: ${rule.source}`,
    `Signed record digest (SHA-256): ${acknowledgment.recordDigest ?? 'none - sign off again'}`,
    ...factLines,
    ...documentLines,
    `Clinician acknowledgment: ${acknowledgment.typedName} / ${acknowledgment.registration} (synthetic, identity unverified)`,
    `Acknowledged at: ${acknowledgment.at}`,
    'The sign-off covers exactly the record with this digest. Any later change to a fact, file or review gives a different digest and blocks export.',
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

export async function buildClaimPackPdf(snapshot: VisitSnapshot, rule: ClaimRule): Promise<Uint8Array> {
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

  for (const [index, line] of buildClaimPackLines(snapshot, rule).entries()) {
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
