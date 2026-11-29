import { consentTexts, spokenConsent } from '@/domain/consent';
import { DEFAULT_LANGUAGE } from '@/domain/language-packs';
import { isLanguageCode } from '@/domain/languages';

export const runtime = 'nodejs';

/** A7: the consent text to show (and read aloud) before registration starts. Public. */
export function GET(request: Request): Response {
  const lang = new URL(request.url).searchParams.get('lang') ?? DEFAULT_LANGUAGE;
  if (!isLanguageCode(lang)) return Response.json({ error: 'Unsupported language' }, { status: 404 });
  const text = consentTexts[lang];
  return Response.json({ ...text, spokenText: spokenConsent(text) }, { headers: { 'Cache-Control': 'no-store' } });
}
