import { createDraftResponse, discardDraftResponse, saveDraftResponse } from '@/server/content-http';

export const runtime = 'nodejs';

type Context = { params: Promise<{ kind: string }> };

export async function POST(request: Request, context: Context): Promise<Response> {
  return createDraftResponse(request, (await context.params).kind);
}

export async function PUT(request: Request, context: Context): Promise<Response> {
  return saveDraftResponse(request, (await context.params).kind);
}

export async function DELETE(request: Request, context: Context): Promise<Response> {
  return discardDraftResponse(request, (await context.params).kind);
}
