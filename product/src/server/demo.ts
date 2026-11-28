import { createEncounter } from '../domain/model';
import { VisitService } from './visit-service';

export const DEMO_ID = 'SYN-IPD-001';

const globalDemo = globalThis as typeof globalThis & { pakkaDemoService?: VisitService };

export function demoService(): VisitService {
  if (!globalDemo.pakkaDemoService) globalDemo.pakkaDemoService = new VisitService();
  if (!globalDemo.pakkaDemoService.get(DEMO_ID)) {
    globalDemo.pakkaDemoService.create(createEncounter(DEMO_ID, 'inpatient'));
  }
  return globalDemo.pakkaDemoService;
}
