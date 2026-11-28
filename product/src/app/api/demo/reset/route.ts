import { demoService, DEMO_ID } from '@/server/demo';

export const runtime = 'nodejs';

export async function POST() {
  const snapshot = demoService().resetSyntheticCase(DEMO_ID);
  return Response.json(snapshot, { headers: { 'Cache-Control': 'no-store' } });
}
