// Schema migrations: numbered SQL files in db/migrations, applied once each, in
// order, and recorded in schema_migrations. Safe to call on every start.

import fs from "node:fs";
import path from "node:path";
import { all, exec, run, tx, nowIso } from "./db";

const DIR = path.join(process.cwd(), "db", "migrations");
// Any fixed number: two servers starting together apply the migrations one after the other.
const LOCK_KEY = 74_260_001;

/** Held until the surrounding transaction ends: servers starting together take their turn. */
export async function startupLock(): Promise<void> {
  await run("SELECT pg_advisory_xact_lock(?)", LOCK_KEY);
}

export function migrationFiles(): string[] {
  return fs.readdirSync(DIR).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort();
}

/** Applies the migrations that are not in the database yet and returns their names. */
export async function migrate(): Promise<string[]> {
  return tx(async () => {
    // Lock first: even creating the bookkeeping table must not be done by two servers at once.
    await startupLock();
    await exec("CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)");
    const done = new Set((await all<{ name: string }>("SELECT name FROM schema_migrations")).map((r) => r.name));
    const applied: string[] = [];
    for (const file of migrationFiles()) {
      if (done.has(file)) continue;
      await exec(fs.readFileSync(path.join(DIR, file), "utf8"));
      await run("INSERT INTO schema_migrations (name, applied_at) VALUES (?, ?)", file, nowIso());
      applied.push(file);
    }
    // Hosted PostgreSQL (Supabase) publishes the public schema through a web API.
    // Row-level security without any policy closes every table to that API; the
    // application itself connects as the owner and is not affected.
    await exec(`DO $$ DECLARE t record; BEGIN
      FOR t IN SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
               WHERE n.nspname = 'public' AND c.relkind = 'r' AND NOT c.relrowsecurity LOOP
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t.relname);
      END LOOP; END $$`);
    return applied;
  });
}
