import { isLanguageCode } from '@/domain/languages';
import { activeSpeechProvider } from '@/server/providers';

export const runtime = 'nodejs';

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const lang = url.searchParams.get('lang');
  const text = url.searchParams.get('text')?.trim() ?? '';
  if (!isLanguageCode(lang)) return Response.json({ error: 'Unsupported language' }, { status: 400 });
  if (!text || text.length > 500) return Response.json({ error: 'Text must be 1 to 500 characters' }, { status: 400 });
  const speech = activeSpeechProvider();
  // No key, or Sarvam resting (no credits): the browser speaks instead (contract §5).
  if (!speech) return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
  try {
    const audio = await speech.synthesize(text, lang);
    return new Response(Buffer.from(audio), { headers: { 'Content-Type': 'audio/wav', 'Cache-Control': 'no-store' } });
  } catch {
    return Response.json({ error: 'Speech synthesis failed' }, { status: 502 });
  }
}
