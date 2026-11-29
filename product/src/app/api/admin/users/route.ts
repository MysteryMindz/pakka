import { createUserResponse, listUsersResponse } from '@/server/admin-http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export function GET(request: Request): Response { return listUsersResponse(request); }
export function POST(request: Request): Promise<Response> { return createUserResponse(request); }
