// Schema migrations: numbered SQL files in db/migrations, applied once each, in order.

import fs from "node:fs";
import path from "node:path";
import { all, exec, run, tx, nowIso } from "./db";

const DIR = path.join(process.cwd(), "db", "migrations");
const LOCK_KEY = 74_260_002;

export async function startupLock(): Promise<void> {
  await run("SELECT pg_advisory_xact_lock(?)", LOCK_KEY);
}

export async function migrate(): Promise<string[]> {
  return tx(async () => {
    await startupLock();
    await exec("CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)");
    const done = new Set((await all<{ name: string }>("SELECT name FROM schema_migrations")).map((r) => r.name));
    const applied: string[] = [];
    for (const file of fs.readdirSync(DIR).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort()) {
      if (done.has(file)) continue;
      await exec(fs.readFileSync(path.join(DIR, file), "utf8"));
      await run("INSERT INTO schema_migrations (name, applied_at) VALUES (?, ?)", file, nowIso());
      applied.push(file);
    }
    return applied;
  });
}
