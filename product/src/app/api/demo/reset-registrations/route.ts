import { registrationService } from '@/server/registration-demo';

export const runtime = 'nodejs';

export function POST(): Response {
  registrationService().resetSyntheticRegistrations();
  return Response.json({ reset: true }, { headers: { 'Cache-Control': 'no-store' } });
}
