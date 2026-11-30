// Runs once when a Next.js server starts. Server-only work is loaded only on the Node.js runtime.
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { checkStartup } = await import('./server/startup');
    checkStartup();
    const { bootstrapAdmin, bootstrapDemoStaff } = await import('./server/bootstrap-admin');
    bootstrapAdmin();
    bootstrapDemoStaff();
    const { startHousekeeping } = await import('./server/housekeeping');
    await startHousekeeping();
  }
}
