import { registrationService } from '@/server/registration-demo';

/** A visit's token and room for page headings, so screens show "GM-001" rather than the long visit ID. */
export function visitLabel(id: string): { token: string; department: string; room: string } | null {
  const record = registrationService().get(id);
  return record ? { token: record.token, department: record.department, room: record.room } : null;
}
