import { get } from "../db";
import { can, denialMessage, type Permission } from "../domain/permissions";

/**
 * Stops a change the acting person is not allowed to make. Every service that
 * changes data calls this first, so the rule holds whatever the screen shows.
 * A null actor is the system itself (scheduled jobs), never a person.
 */
export async function requireCan(actor: string | null, permission: Permission): Promise<void> {
  if (actor === null) return;
  const user = await get<{ role: string; active: number }>("SELECT role, active FROM users WHERE id = ?", actor);
  if (!user || user.active !== 1) throw new Error("Your account is not active");
  if (!can(user.role, permission)) throw new Error(denialMessage(user.role, permission));
}
