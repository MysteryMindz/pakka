import { describe, expect, it } from 'vitest';
import { answerHospitalQuestion } from '../../src/domain/hospital-answers';

describe('source-bounded hospital answers', () => {
  it('answers a known location from one versioned demo entry', () => {
    const answer = answerHospitalQuestion('Where is the pharmacy?');
    expect(answer.kind).toBe('found');
    expect(answer.sourceId).toBe('pharmacy');
    expect(answer.sourceVersion).toMatch(/^demo-ggh-/);
    expect(answer.text).toMatch(/Demo Counter 3/);
  });

  it('declines unknown or clinical questions instead of inventing advice', () => {
    const unknown = answerHospitalQuestion('What are visiting hours on Sunday?');
    expect(unknown.kind).toBe('unknown');
    expect(unknown.text).toMatch(/ask the help desk/i);
    const medicine = answerHospitalQuestion('Can I take extra tablets?');
    expect(medicine.kind).toBe('unknown');
    expect(medicine.text).not.toMatch(/take|dose|tablet/i);
  });
});
