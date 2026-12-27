// Runs once when the server starts, before the first request: the schema is
// migrated (and an empty demo database seeded) before any page can query it.
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { ensureSeeded } = await import("./lib/bootstrap");
    await ensureSeeded();
    const { startPlatformScheduler } = await import("./lib/integrations/caredin/scheduler");
    startPlatformScheduler();
  }
}
