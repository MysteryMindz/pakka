import { test as base } from '@playwright/test';

export { expect, type Page, type Browser } from '@playwright/test';

// Role helpers create separate contexts for each participant. Unlike the page fixture, those contexts
// are not closed automatically after a test. Release them after each journey so long runs do not
// exhaust Chrome's renderer/network resources. Auto fixtures tear down after the ordinary page fixture.
export const test = base.extend<{ closeRoleContexts: void }>({
  closeRoleContexts: [async ({ browser }, use) => {
    await use();
    await Promise.all(browser.contexts().map(context => context.close()));
  }, { auto: true }],
});
