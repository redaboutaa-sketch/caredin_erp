// PostgreSQL access. With DATABASE_URL set, queries go to that server through a
// connection pool. Without it (tests, local development) an embedded PostgreSQL
// (PGlite) is used, so the same SQL and the same migrations run everywhere.

import { AsyncLocalStorage } from "node:async_hooks";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

type Param = string | number | null | undefined;

interface Conn {
  query(sql: string, params: unknown[]): Promise<{ rows: any[] }>;
  exec(sql: string): Promise<void>;
}

interface Driver {
  /** A connection reserved for one transaction. */
  acquire(): Promise<{ conn: Conn; release: () => void }>;
  /** A single statement outside a transaction. */
  direct: Conn;
  close(): Promise<void>;
}

const INT8 = 20;
const NUMERIC = 1700;

/**
 * With DATABASE_CA_CERT (path to a PEM file) the connection is encrypted and the
 * server's certificate is checked against that authority. Without it, the
 * sslmode in the address decides.
 */
export function poolOptions(url: string, env: Record<string, string | undefined> = process.env): { connectionString: string; ssl?: { ca: string; rejectUnauthorized: true } } {
  const caFile = env.DATABASE_CA_CERT;
  if (!caFile) return { connectionString: url };
  // An sslmode in the address would win over the certificate given here: take it out.
  const u = new URL(url);
  u.searchParams.delete("sslmode");
  return { connectionString: u.toString(), ssl: { ca: fs.readFileSync(caFile, "utf8"), rejectUnauthorized: true } };
}

async function pgDriver(url: string): Promise<Driver> {
  const { Pool, types } = (await import("pg")).default;
  // COUNT and SUM come back as bigint/numeric; every amount here fits a JS number (cents).
  types.setTypeParser(INT8, Number);
  types.setTypeParser(NUMERIC, Number);
  const pool = new Pool({ ...poolOptions(url), max: Number(process.env.DATABASE_POOL_MAX ?? 5) });
  const wrap = (c: { query: (sql: string, params?: unknown[]) => Promise<{ rows: any[] }> }): Conn => ({
    query: (sql, params) => c.query(sql, params),
    exec: async (sql) => { await c.query(sql); },
  });
  return {
    acquire: async () => {
      const client = await pool.connect();
      return { conn: wrap(client), release: () => client.release() };
    },
    direct: wrap(pool),
    close: () => pool.end(),
  };
}

async function embeddedDriver(dataDir: string | undefined): Promise<Driver> {
  const { PGlite } = await import("@electric-sql/pglite");
  if (dataDir) fs.mkdirSync(path.dirname(dataDir), { recursive: true });
  const parsers = { [INT8]: Number, [NUMERIC]: Number };
  const pg = new PGlite(dataDir);
  await pg.waitReady;
  const conn: Conn = {
    query: (sql, params) => pg.query(sql, params as any[], { parsers }),
    exec: async (sql) => { await pg.exec(sql); },
  };
  // One connection only: a transaction holds this lock so other requests wait their turn.
  let tail: Promise<void> = Promise.resolve();
  const lock = async () => {
    let release!: () => void;
    const next = new Promise<void>((r) => (release = r));
    const prev = tail;
    tail = tail.then(() => next);
    await prev;
    return release;
  };
  return {
    acquire: async () => ({ conn, release: await lock() }),
    direct: {
      query: async (sql, params) => { const release = await lock(); try { return await conn.query(sql, params); } finally { release(); } },
      exec: async (sql) => { const release = await lock(); try { await conn.exec(sql); } finally { release(); } },
    },
    close: () => pg.close(),
  };
}

const g = globalThis as unknown as { __erpDriver?: Promise<Driver> };

function driver(): Promise<Driver> {
  if (!g.__erpDriver) {
    const url = process.env.DATABASE_URL;
    if (url) g.__erpDriver = pgDriver(url);
    else if (process.env.NODE_ENV === "production") {
      throw new Error("DATABASE_URL is not set. The embedded database is for tests and local development only.");
    } else {
      const dir = process.env.ERP_DB_PATH ?? path.join(process.cwd(), "data", "pgdata");
      g.__erpDriver = embeddedDriver(dir === ":memory:" ? undefined : dir);
    }
  }
  return g.__erpDriver;
}

const scope = new AsyncLocalStorage<{ conn: Conn; depth: number }>();

const numbered = new Map<string, string>();

/** Rewrites `?` placeholders to PostgreSQL's `$1, $2, ...` (question marks inside quoted text are left alone). */
export function toNumbered(sql: string): string {
  const hit = numbered.get(sql);
  if (hit) return hit;
  let out = "";
  let n = 0;
  let quoted = false;
  for (const ch of sql) {
    if (ch === "'") quoted = !quoted;
    out += ch === "?" && !quoted ? `$${++n}` : ch;
  }
  numbered.set(sql, out);
  return out;
}

async function query(sql: string, params: Param[]): Promise<any[]> {
  const conn = scope.getStore()?.conn ?? (await driver()).direct;
  return (await conn.query(toNumbered(sql), params.map((p) => (p === undefined ? null : p)))).rows;
}

export async function all<T = any>(sql: string, ...params: Param[]): Promise<T[]> {
  return (await query(sql, params)) as T[];
}

export async function get<T = any>(sql: string, ...params: Param[]): Promise<T | undefined> {
  return (await query(sql, params))[0] as T | undefined;
}

export async function run(sql: string, ...params: Param[]): Promise<void> {
  await query(sql, params);
}

/** Runs several statements without parameters (migrations). */
export async function exec(sql: string): Promise<void> {
  const conn = scope.getStore()?.conn ?? (await driver()).direct;
  await conn.exec(sql);
}

/**
 * Runs fn in a transaction. Nested calls use savepoints so a service can call
 * another. Statements inside fn must be awaited one after the other: they share
 * one connection.
 */
export async function tx<T>(fn: () => Promise<T>): Promise<T> {
  const outer = scope.getStore();
  if (outer) {
    const sp = `sp${outer.depth}`;
    await outer.conn.exec(`SAVEPOINT ${sp}`);
    try {
      const out = await scope.run({ conn: outer.conn, depth: outer.depth + 1 }, fn);
      await outer.conn.exec(`RELEASE SAVEPOINT ${sp}`);
      return out;
    } catch (e) {
      await outer.conn.exec(`ROLLBACK TO SAVEPOINT ${sp}; RELEASE SAVEPOINT ${sp}`);
      throw e;
    }
  }
  const { conn, release } = await (await driver()).acquire();
  try {
    await conn.exec("BEGIN");
    try {
      const out = await scope.run({ conn, depth: 1 }, fn);
      await conn.exec("COMMIT");
      return out;
    } catch (e) {
      await conn.exec("ROLLBACK");
      throw e;
    }
  } finally {
    release();
  }
}

export function newId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString("hex")}`;
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function today(): string {
  // A fixed "today" exists for demos only; production refuses to start when it is set (lib/env.ts).
  return process.env.ERP_TODAY ?? new Date().toISOString().slice(0, 10);
}

export async function setting(key: string, fallback: string): Promise<string> {
  return (await get<{ value: string }>("SELECT value FROM settings WHERE key = ?", key))?.value ?? fallback;
}

/** Closes the connections (tests, scripts). */
export async function closeDb(): Promise<void> {
  const d = g.__erpDriver;
  g.__erpDriver = undefined;
  if (d) await (await d).close();
}
