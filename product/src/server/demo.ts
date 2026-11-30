import { createEncounter } from '../domain/model';
import { formStore } from './form-store';
import { VisitService } from './visit-service';

export const DEMO_ID = 'SYN-IPD-001';

/**
 * The synthetic inpatient cases the demo creates. A seeded package is demo data (the case is defined as that
 * illustrative example); a case without one waits for the desk to choose. Nothing infers a package from dictation.
 */
export const DEMO_CASES: readonly { id: string; claimPackageId: string | null; description: string }[] = [
  { id: DEMO_ID, claimPackageId: 'angioplasty-one-stent-demo', description: 'Illustrative synthetic angioplasty case' },
  // No seeded package: the desk chooses one, as it would for a real admission.
  { id: 'SYN-IPD-002', claimPackageId: null, description: 'Illustrative synthetic cataract surgery case' },
  { id: 'SYN-IPD-003', claimPackageId: null, description: 'Illustrative synthetic delivery case' },
];

export const isDemoCase = (id: string) => DEMO_CASES.some(item => item.id === id);

const globalDemo = globalThis as typeof globalThis & { pakkaDemoService?: VisitService };

function ensureDemoCases(service: VisitService): void {
  for (const demo of DEMO_CASES) {
    const existing = service.get(demo.id);
    if (!existing) service.create(createEncounter(demo.id, 'inpatient'), demo.claimPackageId ? { claimPackageId: demo.claimPackageId } : {});
    // Databases from before packages existed: give the demo case its declared package once.
    else if (!existing.claimPackage && demo.claimPackageId) service.seedClaimPackage(demo.id, demo.claimPackageId);
  }
}

export function demoService(): VisitService {
  if (!globalDemo.pakkaDemoService) {
    globalDemo.pakkaDemoService = new VisitService();
    ensureDemoCases(globalDemo.pakkaDemoService);
  }
  return globalDemo.pakkaDemoService;
}

/** Resets one demo case to its starting state, including its seeded package. */
export function resetDemoCase(id: string) {
  const demo = DEMO_CASES.find(item => item.id === id);
  if (!demo) throw new Error('Only demo cases may be reset');
  const service = demoService();
  service.resetSyntheticCase(id);
  // The demo case's admission form starts empty again too.
  formStore().clear(id);
  if (demo.claimPackageId) service.seedClaimPackage(id, demo.claimPackageId);
  return service.get(id)!;
}
