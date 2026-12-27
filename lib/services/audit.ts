import { run, newId, nowIso, all } from "../db";

export async function audit(actor: string | null, action: string, entity: string, entityId: string | null, detail?: unknown): Promise<void> {
  await run(
    "INSERT INTO audit_log (id, at, actor, action, entity, entity_id, detail) VALUES (?, ?, ?, ?, ?, ?, ?)",
    newId("aud"), nowIso(), actor, action, entity, entityId, detail === undefined ? null : JSON.stringify(detail),
  );
}

export interface AuditRow { id: string; at: string; actor: string | null; actor_name: string | null; action: string; entity: string; entity_id: string | null; detail: string | null }

export async function auditTrail(entity?: string, entityId?: string, limit = 200): Promise<AuditRow[]> {
  const base = "SELECT a.*, u.name AS actor_name FROM audit_log a LEFT JOIN users u ON u.id = a.actor";
  if (entity && entityId) return await all<AuditRow>(`${base} WHERE a.entity = ? AND a.entity_id = ? ORDER BY a.at`, entity, entityId);
  return await all<AuditRow>(`${base} ORDER BY a.at DESC LIMIT ?`, limit);
}
