import { packFor } from '@/domain/language-packs';
import { isLanguageCode } from '@/domain/languages';

export const runtime = 'nodejs';

export async function GET(_request: Request, context: { params: Promise<{ code: string }> }): Promise<Response> {
  const { code } = await context.params;
  if (!isLanguageCode(code)) return Response.json({ error: 'Unknown language' }, { status: 404 });
  const pack = packFor(code);
  return Response.json({ code, status: pack.status, ui: pack.ui }, { headers: { 'Cache-Control': 'no-store' } });
}
