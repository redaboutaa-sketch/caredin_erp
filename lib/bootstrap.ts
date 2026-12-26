import { all, exec, get, tx } from "./db";
import { migrate } from "./migrate";
import { seed } from "./seed";

const g = globalThis as unknown as { __erpReady?: Promise<void> };

async function prepare(): Promise<void> {
  await migrate();
  const empty = (await get<{ n: number }>("SELECT COUNT(*) AS n FROM users"))!.n === 0;
  if (empty) await tx(() => seed());
}

/** Brings the schema up to date and loads the demo data the first time the app starts on an empty database. */
export function ensureSeeded(): Promise<void> {
  if (!g.__erpReady) {
    g.__erpReady = prepare().catch((e) => {
      g.__erpReady = undefined;
      throw e;
    });
  }
  return g.__erpReady;
}

/** Demo servers only: throws away all data and loads the demo data again. */
export async function resetDemo(): Promise<void> {
  await ensureSeeded();
  const tables = (await all<{ tablename: string }>(
    "SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> 'schema_migrations'",
  )).map((t) => `"${t.tablename}"`);
  if (tables.length) await exec(`TRUNCATE ${tables.join(", ")} CASCADE`);
  g.__erpReady = undefined;
  await ensureSeeded();
}
