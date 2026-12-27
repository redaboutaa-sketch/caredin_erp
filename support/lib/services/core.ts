import { all, get, newId, run } from "../db";
import type { Rules, Topic } from "../domain/light";
import type { Role } from "../domain/permissions";
import { fakePlatform, type Platform } from "../platform/port";

export interface User { id: string; name: string; role: Role }

export const DEFAULT_RULES: Rules = {
  open: { days: [1, 2, 3, 4, 5], from: "08:30", to: "17:30", closedOnHolidays: true },
  urgent: { days: [0, 1, 2, 3, 4, 5, 6], from: "06:30", to: "23:30", closedOnHolidays: false },
  sla: { red: 30, orange: 120, green: 240, grey: 10080 },
  shiftHours: 24,
  riskAt: 75,
  afterHoursAlert: 12,
};

async function setting(key: string): Promise<string | undefined> {
  return (await get<{ value: string }>("SELECT value FROM settings WHERE key = ?", key))?.value;
}
export async function setSetting(key: string, value: string): Promise<void> {
  await run("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value", key, value);
}

/** The demo can move its own clock forward, so deadlines can be shown without waiting. */
export async function now(): Promise<number> {
  return Date.now() + Number((await setting("demo_offset_min")) ?? 0) * 60_000;
}
export async function demoOffset(): Promise<number> {
  return Number((await setting("demo_offset_min")) ?? 0);
}

export async function rules(): Promise<Rules> {
  const raw = await setting("rules");
  return raw ? (JSON.parse(raw) as Rules) : DEFAULT_RULES;
}

export async function topics(): Promise<Topic[]> {
  const rows = await all<{ name: string; colour: Topic["colour"]; no_ai: number; restricted: number }>("SELECT * FROM topics ORDER BY position");
  return rows.map((r) => ({ name: r.name, colour: r.colour, noAi: !!r.no_ai, restricted: !!r.restricted }));
}

export async function platform(): Promise<Platform> {
  return fakePlatform(Number((await setting("demo_t0")) ?? Date.now()));
}

export async function audit(actor: string | null, action: string, entity: string, entityId: string | number | null, detail?: string): Promise<void> {
  await run("INSERT INTO audit_log (id, at, actor_id, action, entity, entity_id, detail) VALUES (?, ?, ?, ?, ?, ?, ?)",
    newId("log"), await now(), actor, action, entity, entityId === null ? null : String(entityId), detail ?? null);
}

export interface AuditRow { at: number; actor_name: string | null; action: string; entity: string; entity_id: string | null; detail: string | null }
export async function auditTrail(limit = 200): Promise<AuditRow[]> {
  return all<AuditRow>(
    "SELECT a.at, u.name AS actor_name, a.action, a.entity, a.entity_id, a.detail FROM audit_log a LEFT JOIN users u ON u.id = a.actor_id ORDER BY a.at DESC, a.id DESC LIMIT ?", limit);
}

export class NotFound extends Error {
  constructor(what = "Not found") { super(what); this.name = "NotFound"; }
}
