export const DEMO_CASE = Object.freeze({
  id: 'SYN-ANG-001',
  patient: 'Ramesh (fictional)',
  age: 72,
  packageName: 'Angioplasty · one stent',
  dischargedAt: '2026-11-27T10:00:00+05:30',
  initialNote: 'Patient underwent angioplasty. One stent was placed. Recovery was stable.'
});

export function freshCase() {
  return {
    note: DEMO_CASE.initialNote,
    answer: '',
    answerConfirmed: false,
    clinician: '',
    registration: '',
    signedAt: null,
    events: [{ at: new Date().toISOString(), text: 'Synthetic case opened' }]
  };
}

export function extractNote(note) {
  const safe = String(note || '').trim();
  const sentences = safe.match(/[^.!?]+[.!?]?/g) || [];
  const procedure = sentences.find(s => /\b(angioplasty|pci|percutaneous coronary intervention)\b/i.test(s));
  const stentCount = sentences.find(s => /\b(one|1)\s+stent\b/i.test(s));
  return {
    procedure: procedure ? { value: 'Angioplasty / PCI', source: procedure.trim() } : null,
    stentCount: stentCount ? { value: 'One stent', source: stentCount.trim() } : null
  };
}

export function extractAnswer(answer) {
  const safe = String(answer || '').trim();
  const brand = safe.match(/\bbrand\s*(?:is|:)?\s*([a-z][a-z0-9-]{2,})\b/i);
  const size = safe.match(/\b(?:size\s*(?:is|:)?\s*)(\d+(?:\.\d+)?\s*(?:by|x|×)\s*\d+(?:\.\d+)?\s*(?:mm|millimet(?:er|re)s?)?)\b/i);
  return {
    stentBrand: brand ? { value: brand[1].trim(), source: safe } : null,
    stentSize: size ? { value: size[1].trim(), source: safe } : null
  };
}

export function checkReadiness(rulebook, record, attachedDocuments = {}) {
  const noteFields = extractNote(record.note);
  const answerFields = extractAnswer(record.answer);
  const fields = { ...noteFields };
  if (record.answerConfirmed) Object.assign(fields, answerFields);

  const items = rulebook.requiredFields.map(rule => {
    if (fields[rule.id]) return { ...rule, status: 'green', evidence: fields[rule.id] };
    if (!record.answerConfirmed && answerFields[rule.id]) {
      return { ...rule, status: 'amber', evidence: answerFields[rule.id] };
    }
    return { ...rule, status: 'red', evidence: null };
  });
  for (const rule of rulebook.requiredDocuments) {
    const file = attachedDocuments[rule.id];
    items.push({ ...rule, status: file ? 'green' : 'red', evidence: file ? { value: file.name, source: 'Uploaded file; content not clinically verified' } : null });
  }
  const complete = items.every(item => item.status === 'green');
  return { items, complete, fields };
}

export function timeRemaining(dischargeIso, now = new Date()) {
  const deadline = new Date(dischargeIso).getTime() + 7 * 24 * 60 * 60 * 1000;
  const difference = deadline - now.getTime();
  if (difference <= 0) return { overdue: true, text: 'Past the 7-day target — check applicable rules' };
  const days = Math.floor(difference / 86400000);
  const hours = Math.floor((difference % 86400000) / 3600000);
  return { overdue: false, text: `${days}d ${hours}h left for claim preparation` };
}
