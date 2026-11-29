import { auditResponse } from '@/server/admin-http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export function GET(request: Request): Response { return auditResponse(request); }
