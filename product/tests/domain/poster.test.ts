import { describe, expect, it } from 'vitest';
import { addressFromRequest, posterTarget, REGISTER_PATH } from '../../src/domain/poster';

const headers = (values: Record<string, string>) => ({ get: (name: string) => values[name.toLowerCase()] ?? null });

describe('entrance poster address', () => {
  it('opens own-phone registration at the hospital address', () => {
    expect(posterTarget('https://opd.example-hospital.in')).toEqual({
      ok: true, url: 'https://opd.example-hospital.in/h/demo-ggh/register?device=own', warnings: [] });
    expect(REGISTER_PATH).toContain('device=own');
  });

  it('keeps a path prefix, drops trailing slashes and adds https when missing', () => {
    expect(posterTarget(' https://example.in/pakka/ ')).toMatchObject({ ok: true, url: 'https://example.in/pakka/h/demo-ggh/register?device=own' });
    expect(posterTarget('opd.example.in')).toMatchObject({ ok: true, url: 'https://opd.example.in/h/demo-ggh/register?device=own', warnings: [] });
  });

  it('warns when phones cannot reach the address or cannot use the microphone', () => {
    expect(posterTarget('http://localhost:3000')).toMatchObject({ ok: true, warnings: ['local', 'not-https'] });
    expect(posterTarget('http://127.0.0.1:3000')).toMatchObject({ ok: true, warnings: ['local', 'not-https'] });
    expect(posterTarget('http://192.168.1.20:3000')).toMatchObject({ ok: true, warnings: ['not-https'] });
    expect(posterTarget('https://abc.trycloudflare.com')).toMatchObject({ ok: true, warnings: [] });
  });

  it('refuses what cannot go on a poster', () => {
    for (const bad of ['', '   ', 'ftp://example.in', 'https://user:pw@example.in', 'https://example.in/?x=1', 'https://example.in/#top', 'https://exa mple.in']) {
      expect(posterTarget(bad).ok).toBe(false);
    }
  });

  it('starts from the address the admin opened the page at, preferring proxy headers', () => {
    expect(addressFromRequest(headers({ host: 'localhost:3000' }))).toBe('http://localhost:3000');
    expect(addressFromRequest(headers({ host: 'internal:3000', 'x-forwarded-host': 'opd.example.in', 'x-forwarded-proto': 'https' })))
      .toBe('https://opd.example.in');
    expect(addressFromRequest(headers({}))).toBe('http://localhost:3000');
  });
});
