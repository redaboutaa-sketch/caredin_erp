// Connection to the CaredIn platform's finance API. The address and the key
// come from the environment only; without them the integration is simply off
// and the CSV import remains.

type Env = Record<string, string | undefined>;

export interface PlatformConfig { url: string; key: string; syncMinutes: number; autoWriteback: boolean }

export function platformConfig(env: Env = process.env): PlatformConfig | null {
  if (!env.CAREDIN_API_URL || !env.CAREDIN_API_KEY) return null;
  const minutes = Number(env.CAREDIN_SYNC_MINUTES ?? 15);
  return {
    url: env.CAREDIN_API_URL.replace(/\/+$/, ""),
    key: env.CAREDIN_API_KEY,
    syncMinutes: Number.isFinite(minutes) && minutes >= 1 ? minutes : 15,
    // Off by default: a payment matched by the machine waits for a person before it is reported.
    autoWriteback: env.CAREDIN_WRITEBACK_AUTO === "1",
  };
}

/** A local or made-up address: the only kind a demo installation may call. */
export function isTestAddress(url: string): boolean {
  let host: string;
  try {
    host = new URL(url).hostname;
  } catch {
    return false;
  }
  return host === "localhost" || host === "127.0.0.1" || !host.includes(".") || /\.(test|example|localhost)$/.test(host);
}
