import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { get } from "./db";
import { authMode } from "./auth/mode";
import { resolveUser, type HubUser } from "./auth/resolve";

/**
 * The person making this request. With personal login, someone who is not
 * signed in, or has no active Finance Hub account, is sent to the login page.
 */
export async function currentUser(): Promise<HubUser> {
  if (authMode() === "demo") {
    const id = (await cookies()).get("erp_user")?.value ?? "u_clerk";
    const user =
      (await get<HubUser>("SELECT * FROM users WHERE id = ? AND active = 1", id)) ??
      (await get<HubUser>("SELECT * FROM users WHERE active = 1 ORDER BY id LIMIT 1"));
    if (!user) throw new Error("The demo database has no users");
    return user;
  }
  const { supabaseIdentity } = await import("./auth/supabase");
  const identity = await supabaseIdentity();
  if (!identity) redirect("/login");
  const resolved = await resolveUser(identity);
  if (!resolved.user) redirect("/login?error=no-access");
  return resolved.user;
}
