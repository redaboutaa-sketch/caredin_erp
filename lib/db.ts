// Embedded SQLite database (node:sqlite, no native dependency). The schema
// uses portable SQL so it can move to PostgreSQL when the tool goes live.

import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

type Param = string | number | null;

const DB_PATH = process.env.ERP_DB_PATH ?? path.join(process.cwd(), "data", "finance.db");

const g = globalThis as unknown as { __erpDb?: DatabaseSync };

function open(): DatabaseSync {
  if (g.__erpDb) return g.__erpDb;
  if (DB_PATH !== ":memory:") fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  const db = new DatabaseSync(DB_PATH);
  db.exec("PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;");
  db.exec(fs.readFileSync(path.join(process.cwd(), "db", "schema.sql"), "utf8"));
  g.__erpDb = db;
  return db;
}

export function dbPath(): string {
  return DB_PATH;
}

export function db(): DatabaseSync {
  return open();
}

export function isEmpty(): boolean {
  return (open().prepare("SELECT COUNT(*) AS n FROM users").get() as { n: number }).n === 0;
}

export function all<T = any>(sql: string, ...params: Param[]): T[] {
  // node:sqlite returns null-prototype rows; copy them into plain objects (React requires it).
  return db().prepare(sql).all(...params).map((r) => ({ ...r })) as T[];
}

export function get<T = any>(sql: string, ...params: Param[]): T | undefined {
  const row = db().prepare(sql).get(...params);
  return row ? ({ ...row } as T) : undefined;
}

export function run(sql: string, ...params: Param[]): void {
  db().prepare(sql).run(...params);
}

let depth = 0;

/** Runs fn in a transaction; nested calls use savepoints so a service can call another. */
export function tx<T>(fn: () => T): T {
  const d = db();
  const sp = `sp${depth}`;
  d.exec(depth === 0 ? "BEGIN" : `SAVEPOINT ${sp}`);
  depth++;
  try {
    const out = fn();
    depth--;
    d.exec(depth === 0 ? "COMMIT" : `RELEASE ${sp}`);
    return out;
  } catch (e) {
    depth--;
    d.exec(depth === 0 ? "ROLLBACK" : `ROLLBACK TO ${sp}; RELEASE ${sp}`);
    throw e;
  }
}

export function newId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString("hex")}`;
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function today(): string {
  return process.env.ERP_TODAY ?? new Date().toISOString().slice(0, 10);
}

export function setting(key: string, fallback: string): string {
  return get<{ value: string }>("SELECT value FROM settings WHERE key = ?", key)?.value ?? fallback;
}

/** Closes the connection (tests). */
export function closeDb(): void {
  g.__erpDb?.close();
  g.__erpDb = undefined;
}
