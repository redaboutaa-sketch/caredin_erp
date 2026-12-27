import { cookies } from "next/headers";
import { get } from "./db";
import { ensureReady } from "./bootstrap";
import type { User } from "./services/core";

/** Demo only: the role is chosen in the side bar. There is no real sign-in yet. */
export async function currentUser(): Promise<User> {
  await ensureReady();
  const id = (await cookies()).get("support_user")?.value ?? "u_lead";
  const user = (await get<User>("SELECT id, name, role FROM users WHERE id = ? AND active = 1", id)) ?? (await get<User>("SELECT id, name, role FROM users ORDER BY id LIMIT 1"));
  if (!user) throw new Error("The demo database has no users");
  return user;
}
