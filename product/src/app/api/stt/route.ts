import { isLanguageCode } from '@/domain/languages';
import { SpeechProviderError } from '@/server/adapters/speech/sarvam';
import { speechProvider } from '@/server/providers';

export const runtime = 'nodejs';

const AUDIO_TYPES = ['audio/webm', 'audio/ogg', 'audio/wav', 'audio/x-wav', 'audio/wave', 'audio/mp4', 'audio/mpeg'];
const headers = { 'Cache-Control': 'no-store' };

export async function POST(request: Request): Promise<Response> {
  const speech = speechProvider();
  if (!speech) return Response.json({ error: 'Server speech recognition is not configured', provider: 'none' }, { status: 501, headers });
  let form: FormData;
  try {
    if (Number(request.headers.get('content-length') ?? 0) > 3 * 1024 * 1024) throw new Error('too large');
    form = await request.formData();
  } catch {
    return Response.json({ error: 'Send multipart/form-data with an audio file up to 2 MB' }, { status: 422, headers });
  }
  const audio = form.get('audio');
  const hint = form.get('languageHint');
  if (!(audio instanceof Blob)) return Response.json({ error: 'An audio file is required' }, { status: 422, headers });
  const type = audio.type.split(';')[0].trim().toLowerCase();
  if (!AUDIO_TYPES.includes(type)) return Response.json({ error: 'Unsupported audio type' }, { status: 422, headers });
  if (audio.size < 1024 || audio.size > 2 * 1024 * 1024) return Response.json({ error: 'Audio must be 1 KB to 2 MB' }, { status: 422, headers });
  if (hint !== null && hint !== 'auto' && !isLanguageCode(hint)) return Response.json({ error: 'Unsupported languageHint' }, { status: 422, headers });
  try {
    const extension = type.split('/')[1].replace('x-', '').replace('mpeg', 'mp3');
    const transcript = await speech.transcribe(audio, `speech.${extension}`, isLanguageCode(hint) ? hint : null);
    return Response.json({ ...transcript, provider: speech.name }, { headers });
  } catch (error) {
    const message = error instanceof SpeechProviderError ? error.message : 'Speech recognition failed';
    return Response.json({ error: message }, { status: 502, headers });
  }
}
