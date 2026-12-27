import { describe, it, expect, afterEach } from "vitest";
import { appMode, environmentProblems, pdfReadingEnabled } from "@/lib/env";

process.env.ERP_DB_PATH = ":memory:";

const PROD = { NODE_ENV: "production", DATABASE_URL: "postgres://u:p@db.example.eu:5432/postgres?sslmode=require", SUPABASE_URL: "https://x.supabase.co", SUPABASE_ANON_KEY: "k", APP_URL: "https://finance.example.nl" };

describe("demo or production", () => {
  it("is production on a production build unless the demo is asked for", () => {
    expect(appMode({ NODE_ENV: "production" })).toBe("production");
    expect(appMode({ NODE_ENV: "production", APP_MODE: "demo" })).toBe("demo");
    expect(appMode({ NODE_ENV: "development" })).toBe("demo");
    expect(() => appMode({ APP_MODE: "staging" })).toThrow();
  });
  it("accepts a clean production configuration", () => {
    expect(environmentProblems(PROD)).toEqual([]);
  });
  it("refuses demo settings, missing sign-in settings and a plain http address in production", () => {
    for (const k of ["DEMO_USER", "DEMO_PASSWORD", "DEMO_RESET", "ERP_TODAY"]) {
      expect(environmentProblems({ ...PROD, [k]: "1" }).join()).toContain(k);
    }
    expect(environmentProblems({ NODE_ENV: "production" })).toHaveLength(3);
    expect(environmentProblems({ ...PROD, DATABASE_URL: "postgres://u:p@db.example.eu:5432/postgres" }).join()).toMatch(/encrypted/);
    expect(environmentProblems({ ...PROD, DATABASE_URL: "postgres://u:p@db.example.eu:5432/postgres", DATABASE_CA_CERT: "/run/ca.pem" })).toEqual([]);
    expect(environmentProblems({ ...PROD, DATABASE_URL: "postgres://u:p@db:5432/erp" })).toEqual([]);
    expect(environmentProblems({ ...PROD, APP_URL: "http://finance.example.nl" }).join()).toMatch(/https/);
  });
  it("asks nothing of a demo", () => {
    expect(environmentProblems({ APP_MODE: "demo", DEMO_RESET: "1", ERP_TODAY: "2026-12-01" })).toEqual([]);
  });
  it("reads PDF invoices in production only when switched on", () => {
    expect(pdfReadingEnabled({ ...PROD, ANTHROPIC_API_KEY: "k" })).toBe(false);
    expect(pdfReadingEnabled({ ...PROD, ANTHROPIC_API_KEY: "k", PDF_AI_ENABLED: "1" })).toBe(true);
    expect(pdfReadingEnabled({ ...PROD, PDF_AI_ENABLED: "1" })).toBe(false);
    expect(pdfReadingEnabled({ APP_MODE: "demo", ANTHROPIC_API_KEY: "k" })).toBe(true);
  });
});

// Needs a database it can throw away: runs on the embedded database only.
describe.skipIf(Boolean(process.env.DATABASE_URL))("installation and database of the same kind", () => {
  const saved = { ...process.env };
  const env = process.env as Record<string, string | undefined>;
  const FIRST_START = { INITIAL_OWNER_EMAIL: "Owner@Example.NL", INITIAL_OWNER_NAME: "First Owner", COMPANY_NAME: "Test B.V.", COMPANY_IBAN: "NL91 ABNA 0417 1643 00", COMPANY_BIC: "abnanl2a" };

  /** Same database, the app restarted with another configuration. */
  async function restart(vars: Record<string, string>, newDatabase = false) {
    for (const k of Object.keys(env)) if (!(k in saved)) delete env[k];
    Object.assign(env, saved, { ERP_DB_PATH: ":memory:" }, vars);
    (globalThis as any).__erpReady = undefined;
    if (newDatabase) await (await import("@/lib/db")).closeDb();
    return import("@/lib/bootstrap");
  }
  const production = (extra: Record<string, string> = {}) => ({ APP_MODE: "production", SUPABASE_URL: PROD.SUPABASE_URL, SUPABASE_ANON_KEY: "k", APP_URL: PROD.APP_URL, ...extra });
  afterEach(() => { Object.assign(env, saved); });

  it("does not set up an empty production database without an owner and a company", async () => {
    const b = await restart(production(), true);
    await expect(b.ensureSeeded()).rejects.toThrow(/INITIAL_OWNER_EMAIL.*COMPANY_IBAN/);
    // The failed start leaves nothing behind, not even the tables.
    const { get } = await import("@/lib/db");
    expect((await get("SELECT to_regclass('public.users') AS t")).t).toBeNull();
  });

  it("sets up production with one owner and reference data, and no demo data", async () => {
    const b = await restart(production(FIRST_START));
    await b.ensureSeeded();
    const { all, get } = await import("@/lib/db");
    expect(await all("SELECT name, email, role, active FROM users")).toEqual([{ name: "First Owner", email: "owner@example.nl", role: "OWNER", active: 1 }]);
    expect((await get("SELECT value FROM settings WHERE key = 'company_iban'")).value).toBe("NL91ABNA0417164300");
    expect(await b.databaseKind()).toBe("production");
    expect((await get("SELECT COUNT(*) AS n FROM gl_accounts")).n).toBeGreaterThan(10);
    for (const t of ["vendors", "ap_invoices", "ar_invoices", "zzp_invoices", "bank_transactions", "purchase_orders", "journal_entries"]) {
      expect((await get(`SELECT COUNT(*) AS n FROM ${t}`)).n, t).toBe(0);
    }
    expect((await get("SELECT COUNT(*) AS n FROM users WHERE email LIKE '%.example'")).n).toBe(0);
  });

  it("starts again on its own database without the first-start settings and changes nothing", async () => {
    const b = await restart(production());
    await b.ensureSeeded();
    expect((await (await import("@/lib/db")).get("SELECT COUNT(*) AS n FROM users")).n).toBe(1);
  });

  it("refuses to run a demo on the production database, and never resets it", async () => {
    const b = await restart({ APP_MODE: "demo", DEMO_RESET: "1" });
    await expect(b.ensureSeeded()).rejects.toThrow(/demo installation.*production database/);
    await expect(b.resetDemo()).rejects.toThrow();
    const { get } = await import("@/lib/db");
    expect((await get("SELECT email FROM users")).email).toBe("owner@example.nl");
  });

  it("refuses to reset from a production installation", async () => {
    const b = await restart(production());
    await expect(b.resetDemo()).rejects.toThrow(/Only a demo installation/);
  });

  it("refuses to start production with a demo setting", async () => {
    const b = await restart(production({ DEMO_RESET: "1" }));
    await expect(b.ensureSeeded()).rejects.toThrow(/DEMO_RESET/);
  });

  it("refuses to start production on a demo database, or on unmarked data", async () => {
    await (await restart({ APP_MODE: "demo" }, true)).ensureSeeded();
    const b = await restart(production(FIRST_START));
    await expect(b.ensureSeeded()).rejects.toThrow(/production installation.*demo database/);
    const { run, get } = await import("@/lib/db");
    expect((await get("SELECT COUNT(*) AS n FROM users")).n).toBe(6);
    await run("DELETE FROM settings WHERE key = 'environment'");
    await expect((await restart(production(FIRST_START))).ensureSeeded()).rejects.toThrow(/not marked/);
    await expect((await restart({ APP_MODE: "demo" })).ensureSeeded()).rejects.toThrow(/not marked/);
  });
});
