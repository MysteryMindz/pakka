export interface ImplantSizeProposal { value: string; source: string; }

const uncertainOrNegated = /\b(no|not|without|didn't|wasn't|maybe|perhaps|possibly|unclear|unsure)\b/i;
const dimensions = /\b(\d(?:\.\d+)?)\s*(?:by|x|×)\s*(\d{1,2}(?:\.\d+)?)\s*(?:mm|millimet(?:er|re)s?)\b/i;

// This deliberately narrow extractor is for synthetic demo wording. It is not
// a clinical NLP model and never turns a match into a confirmed fact.
export function extractImplantSize(text: string): ImplantSizeProposal | null {
  const sentences = text.match(/[^.!?]+[.!?]?/g) ?? [];
  for (const raw of sentences) {
    const sentence = raw.trim();
    if (!/\bstent\b/i.test(sentence) || uncertainOrNegated.test(sentence)) continue;
    const match = sentence.match(dimensions);
    if (match) return { value: `${match[1]} × ${match[2]} mm`, source: sentence };
  }
  return null;
}
