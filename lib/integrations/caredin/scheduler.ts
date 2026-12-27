// The scheduled run: collect from the platform, then report the payments that
// are due. Started once per server; the lease in the database keeps two
// servers from collecting at the same time.

import { platformConfig } from "./config";

const g = globalThis as unknown as { __erpPlatformTimer?: ReturnType<typeof setInterval> };

export async function runPlatformJob(): Promise<void> {
  const { syncPlatform } = await import("../../services/platform");
  const { sendWritebacks } = await import("../../services/writeback");
  try {
    const r = await syncPlatform(null);
    if (r.error) console.error(`[platform] collection failed: ${r.error}`);
  } catch (e) {
    console.error(`[platform] collection failed: ${e instanceof Error ? e.message : e}`);
  }
  try {
    await sendWritebacks();
  } catch (e) {
    console.error(`[platform] payment reports failed: ${e instanceof Error ? e.message : e}`);
  }
}

export function startPlatformScheduler(): void {
  const cfg = platformConfig();
  if (!cfg || g.__erpPlatformTimer) return;
  const first = setTimeout(runPlatformJob, 10_000);
  first.unref();
  g.__erpPlatformTimer = setInterval(runPlatformJob, cfg.syncMinutes * 60_000);
  g.__erpPlatformTimer.unref();
}
