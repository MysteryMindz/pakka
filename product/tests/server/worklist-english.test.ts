import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WorklistRow } from '../../src/server/worklist';

const mode = vi.hoisted(() => ({ value: 'synthetic' as 'synthetic' | 'real' }));
vi.mock('../../src/server/config', async original => ({ ...(await original<typeof import('../../src/server/config')>()), dataMode: () => mode.value }));
import { scriptLanguage, withEnglish } from '../../src/server/worklist-english';

type Global = Record<string, unknown>;
const row = (name: string, problem: string): WorklistRow => ({
  encounterId: `OPD-${name}`, token: 'GM-001', department: 'General Medicine', room: 'Room 14', name, age: '52', sex: 'female', problem,
  status: 'waiting', carePlan: 'none', vitals: null, intake: null, language: scriptLanguage(problem) ?? scriptLanguage(name),
});
const english: Record<string, string> = { 'सुनीता शर्मा': 'Sunita Sharma', 'बुखार और खांसी': 'fever and cough', 'இருமல்': 'cough' };

beforeEach(() => { mode.value = 'synthetic'; delete (globalThis as Global).pakkaWorklistEnglish; });
afterEach(() => { delete (globalThis as Global).pakkaAi; delete (globalThis as Global).pakkaWorklistEnglish; });

describe('worklist English for the doctor', () => {
  it('knows the language from the script, so mixed English words do not hide a Hindi complaint', () => {
    expect(scriptLanguage('बुखार और fever')).toBe('hi');
    expect(scriptLanguage('இருமல்')).toBe('ta');
    expect(scriptLanguage('fever and cough')).toBeNull();
  });

  it('adds an automatic English name and problem, translates each text once, and leaves English rows alone', async () => {
    const translate = vi.fn(async ({ text }: { text: string }) => english[text] ?? null);
    (globalThis as Global).pakkaAi = { name: 'sarvam', translate };
    const rows = [row('सुनीता शर्मा', 'बुखार और खांसी'), row('முருகன்', 'இருமல்'), row('Ravi Kumar', 'fever and cough')];
    const shown = await withEnglish(rows);
    expect(shown[0].english).toEqual({ name: 'Sunita Sharma', problem: 'fever and cough', method: 'ai', complete: true });
    // The AI could not translate the name: it is spelled in English letters by rule (labelled as such), never invented.
    expect(shown[1].english).toEqual({ name: 'Murugan', problem: 'cough', method: 'ai', complete: true });
    expect(shown[2]).toEqual(rows[2]);
    const calls = translate.mock.calls.length;
    await withEnglish(rows);
    expect(translate.mock.calls.length).toBe(calls + 1); // cached texts are not asked again; only the name that failed is
  });

  it('never sends real patients’ words to a provider, and still gives staff English from Pakka’s own rules', async () => {
    mode.value = 'real';
    const translate = vi.fn(async () => 'x');
    (globalThis as Global).pakkaAi = { name: 'sarvam', translate };
    const rows = [row('सुनीता शर्मा', 'बुखार और खांसी')];
    const [shown] = await withEnglish(rows);
    expect(translate).not.toHaveBeenCalled();
    expect(shown.english).toEqual({ name: 'Sunita Sharma', problem: 'fever and cough', method: 'rules', complete: true });
    expect(shown.name).toBe('सुनीता शर्मा'); // the patient's own words stay as the record
  });

  it('gives English without any AI configured', async () => {
    const [shown] = await withEnglish([row('முருகன்', 'காய்ச்சல் மற்றும் தலைவலி')]);
    expect(shown.english).toEqual({ name: 'Murugan', problem: 'fever and headache', method: 'rules', complete: true });
  });
});
