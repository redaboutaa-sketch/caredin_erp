// Start-up: schema, then demonstration data in an empty database.

import { exec, get, tx } from "./db";
import { migrate, startupLock } from "./migrate";
import { seed } from "./seed";
import { raiseAlerts } from "./services/questions";

const g = globalThis as unknown as { __supportReady?: Promise<void> };

async function prepare(): Promise<void> {
  await migrate();
  await tx(async () => {
    await startupLock();
    if (!(await get("SELECT 1 FROM users LIMIT 1"))) await seed(Date.now());
  });
  await raiseAlerts();
}

export function ensureReady(): Promise<void> {
  if (!g.__supportReady) g.__supportReady = prepare().catch((e) => { g.__supportReady = undefined; throw e; });
  return g.__supportReady;
}

/** Puts the demonstration back to its starting point. */
export async function resetDemo(): Promise<void> {
  await ensureReady();
  await tx(async () => {
    await startupLock();
    await exec("TRUNCATE audit_log, signals, canned_replies, block_requests, alerts, attachments, messages, questions, topics, settings, users RESTART IDENTITY");
    await seed(Date.now());
  });
  await raiseAlerts();
}
