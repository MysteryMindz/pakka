import { expect, test } from '@playwright/test';
import { pageAs } from './auth';

test('desk records an observed scheme step without claiming portal integration', async ({ browser, baseURL }) => {
  const page = await pageAs(browser, 'desk', baseURL!);
  const event = { id: 'step-1', kind: 'admitted', label: 'Admitted', at: '2026-11-29T10:00:00.000Z',
    reference: null, note: null, recordedBy: { name: 'Demo Mitra', role: 'desk' },
    recordedAt: '2026-11-29T10:00:00.000Z', withdrawn: null };
  const base = { encounterId: 'SYN-IPD-001', countdown: null,
    rule: { id: 'angioplasty-one-stent-demo', version: 'synthetic-1', claimTargetDays: 7,
      claimTargetSource: 'Illustrative demo reminder', illustrative: true } };
  const empty = { ...base, status: 'not_started', events: [], next: [{ kind: 'admitted', label: 'Admitted' }] };
  const admitted = { ...base, status: 'admitted', events: [event], next: [{ kind: 'preauth_requested', label: 'Pre-authorisation requested on the portal' }] };
  let current: unknown = empty;
  const submitted: { body?: Record<string, unknown> } = {};
  await page.route('**/api/visits/SYN-IPD-001/claim-case', route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(current) }));
  await page.route('**/api/visits/SYN-IPD-001/claim-case/events', async route => {
    submitted.body = route.request().postDataJSON() as Record<string, unknown>;
    current = admitted;
    await route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ event, case: admitted }) });
  });

  await page.goto('/desk/SYN-IPD-001');
  const timeline = page.getByRole('region', { name: 'Scheme case timeline' });
  await expect(timeline.getByText('No steps recorded yet. Start with admission.')).toBeVisible();
  await expect(timeline.getByText('Pakka does not connect to that portal, submit a claim, or decide approval.')).toBeVisible();
  await timeline.getByRole('button', { name: 'Use current time' }).click();
  await timeline.getByRole('button', { name: 'Record step in Pakka' }).click();
  await expect(timeline.getByText('Admitted recorded in Pakka.')).toBeVisible();
  await expect(timeline.getByText('Current stage: admitted')).toBeVisible();
  expect(submitted.body?.kind).toBe('admitted');
  expect(typeof submitted.body?.actionId).toBe('string');
  expect(typeof submitted.body?.at).toBe('string');
});

test('nurse sees ward steps but cannot enter scheme portal outcomes', async ({ browser, baseURL }) => {
  const page = await pageAs(browser, 'nurse', baseURL!);
  const view = { encounterId: 'SYN-IPD-001', status: 'admitted', events: [], countdown: null,
    rule: { id: 'angioplasty-one-stent-demo', version: 'synthetic-1', claimTargetDays: 7,
      claimTargetSource: 'Illustrative demo reminder', illustrative: true },
    next: [{ kind: 'admitted', label: 'Admitted' }, { kind: 'discharged', label: 'Discharged' },
      { kind: 'preauth_approved', label: 'Portal shows pre-authorisation approved' }] };
  await page.route('**/api/visits/SYN-IPD-001/claim-case', route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(view) }));
  await page.goto('/nurse/visit/SYN-IPD-001');
  const timeline = page.getByRole('region', { name: 'Scheme case timeline' });
  const steps = timeline.getByLabel('Step seen on the portal or ward');
  await expect(steps.locator('option')).toHaveCount(2);
  await expect(steps.locator('option', { hasText: 'Portal shows pre-authorisation approved' })).toHaveCount(0);
});
