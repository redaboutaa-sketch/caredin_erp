// Start-up: checks the configuration, brings the schema up to date, and makes
// sure this installation and its database are of the same kind. A demo
// database carries the mark "demo", a production database "production"; the
// two never mix, whatever DATABASE_URL someone sets by mistake.

import { all, exec, get, run, tx, nowIso, newId } from "./db";
import { appMode, assertEnvironment, type AppMode } from "./env";
import { migrate, startupLock } from "./migrate";
import { seed } from "./seed";
import { COST_CENTERS, insertChartOfAccounts } from "./reference";
import { isValidIban, normalizeIban } from "./domain/iban";

const g = globalThis as unknown as { __erpReady?: Promise<void> };

export async function databaseKind(): Promise<AppMode | "empty" | "unmarked"> {
  const mark = (await get<{ value: string }>("SELECT value FROM settings WHERE key = 'environment'"))?.value;
  if (mark === "demo" || mark === "production") return mark;
  const users = (await get<{ n: number }>("SELECT COUNT(*) AS n FROM users"))!.n;
  return users === 0 ? "empty" : "unmarked";
}

/** First start of a production installation: the chart of accounts, the cost centers, the company and one owner. No demo data. */
async function setUpProduction(): Promise<void> {
  const email = (process.env.INITIAL_OWNER_EMAIL ?? "").trim().toLowerCase();
  const name = (process.env.INITIAL_OWNER_NAME ?? "").trim();
  const company = (process.env.COMPANY_NAME ?? "").trim();
  const iban = process.env.COMPANY_IBAN ?? "";
  const missing = [
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && "INITIAL_OWNER_EMAIL",
    !name && "INITIAL_OWNER_NAME",
    !company && "COMPANY_NAME",
    !isValidIban(iban) && "COMPANY_IBAN (a valid IBAN)",
  ].filter(Boolean);
  if (missing.length) throw new Error(`The database is empty. To set it up, give: ${missing.join(", ")}`);
  await tx(async () => {
    await run("INSERT INTO settings (key, value) VALUES ('environment', 'production'), ('company_name', ?), ('company_iban', ?), ('company_bic', ?)",
      company, normalizeIban(iban), (process.env.COMPANY_BIC ?? "").trim().toUpperCase());
    await insertChartOfAccounts();
    for (const [code, label, budget] of COST_CENTERS) {
      await run("INSERT INTO cost_centers (code, name, owner_id, annual_budget_cents) VALUES (?, ?, NULL, ?)", code, label, budget);
    }
    const id = newId("u");
    await run("INSERT INTO users (id, name, email, role, active, created_at) VALUES (?, ?, ?, 'OWNER', 1, ?)", id, name, email, nowIso());
    await run("INSERT INTO audit_log (id, at, actor, action, entity, entity_id, detail) VALUES (?, ?, NULL, 'INSTALLATION_SET_UP', 'user', ?, ?)",
      newId("aud"), nowIso(), id, JSON.stringify({ owner: email }));
  });
}

async function prepare(): Promise<void> {
  assertEnvironment();
  const mode = appMode();
  // One transaction under the start-up lock: two servers starting together never both set up the database.
  await tx(async () => {
    await startupLock();
    await migrate();
    const kind = await databaseKind();
    if (kind === "empty") {
      if (mode === "demo") await seed();
      else await setUpProduction();
      return;
    }
    if (kind !== mode) {
      throw new Error(
        kind === "unmarked"
          ? "This database holds data but is not marked as demo or production. Refusing to use it."
          : `This is a ${mode} installation but DATABASE_URL points to a ${kind} database. Refusing to start.`,
      );
    }
  });
}

/** Runs the start-up checks once; every later call waits for the same result. */
export function ensureSeeded(): Promise<void> {
  if (!g.__erpReady) {
    g.__erpReady = prepare().catch((e) => {
      g.__erpReady = undefined;
      throw e;
    });
  }
  return g.__erpReady;
}

/** Demo installations only: throws away all data and loads the demo data again. */
export async function resetDemo(): Promise<void> {
  if (appMode() !== "demo") throw new Error("Only a demo installation can be reset");
  await ensureSeeded();
  // Checked again on the database itself: never empty anything that is not marked as demo.
  if ((await databaseKind()) !== "demo") throw new Error("This database is not a demo database");
  const tables = (await all<{ tablename: string }>(
    "SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> 'schema_migrations'",
  )).map((t) => `"${t.tablename}"`);
  if (tables.length) await exec(`TRUNCATE ${tables.join(", ")} CASCADE`);
  g.__erpReady = undefined;
  await ensureSeeded();
}
