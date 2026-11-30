// Runs once when a Next.js server starts. Server-only work is loaded only on the Node.js runtime.
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { checkStartup } = await import('./server/startup');
    checkStartup();
    const { bootstrapAdmin, bootstrapDemoStaff } = await import('./server/bootstrap-admin');
    bootstrapAdmin();
    bootstrapDemoStaff();
    // On a hosted synthetic demo (demo logins or a bootstrap admin): today's patients, one urgent alert and the claim and form cases, so no screen starts empty.
    try {
      const { seedDemoData } = await import('./server/demo-seed');
      const added = seedDemoData();
      if (added) console.info(`Pakka demo: added ${added.patients} patients, ${added.alerts} alert, ${added.implant ? 1 : 0} claim answer, ${added.formSections} form sections.`);
    } catch (error) {
      // Demo data must never stop the server.
      console.error(`Pakka demo: could not add demo data: ${error instanceof Error ? error.message : String(error)}`);
    }
    const { startHousekeeping } = await import('./server/housekeeping');
    await startHousekeeping();
  }
}
