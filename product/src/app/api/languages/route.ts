import { DEFAULT_LANGUAGE, packFor } from '@/domain/language-packs';
import { languageCodes, languageInfo } from '@/domain/languages';
import { providerConfig } from '@/server/config';
import { sarvamSupports } from '@/server/adapters/speech/sarvam';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export function GET(): Response {
  const sarvam = providerConfig().sarvamApiKey !== null;
  const languages = languageCodes.map(code => {
    const info = languageInfo[code];
    const pack = packFor(code);
    const supported = sarvamSupports(code);
    return {
      code, bcp47: info.bcp47, name: info.name, nativeName: info.nativeName, script: info.script,
      status: pack.status, reviewedBy: pack.reviewedBy,
      speech: { serverStt: sarvam && supported.stt, serverTts: sarvam && supported.tts },
    };
  });
  return Response.json({ default: DEFAULT_LANGUAGE, languages }, { headers: { 'Cache-Control': 'no-store' } });
}
