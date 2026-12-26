// Links a signed-in identity to a Finance Hub user. Having an account with the
// identity provider is not enough: the owner must have added the person here,
// with a role, and the account must be active.

import { get, run } from "../db";

export interface Identity {
  authId: string;
  email: string;
  emailVerified: boolean;
}

export interface HubUser {
  id: string; name: string; email: string; role: string; cost_center: string | null; active: number; auth_id: string | null;
}

export type Resolution = { user: HubUser; denied?: undefined } | { user?: undefined; denied: "UNKNOWN" | "INACTIVE" | "UNVERIFIED" | "OTHER_ACCOUNT" };

export async function resolveUser(identity: Identity): Promise<Resolution> {
  let user = await get<HubUser>("SELECT * FROM users WHERE auth_id = ?", identity.authId);
  if (!user) {
    const invited = await get<HubUser>("SELECT * FROM users WHERE lower(email) = lower(?)", identity.email);
    if (!invited) return { denied: "UNKNOWN" };
    // The e-mail is already tied to another sign-in account: never hand it over silently.
    if (invited.auth_id) return { denied: "OTHER_ACCOUNT" };
    if (!identity.emailVerified) return { denied: "UNVERIFIED" };
    if (invited.active !== 1) return { denied: "INACTIVE" };
    await run("UPDATE users SET auth_id = ? WHERE id = ? AND auth_id IS NULL", identity.authId, invited.id);
    user = { ...invited, auth_id: identity.authId };
  }
  if (user.active !== 1) return { denied: "INACTIVE" };
  return { user };
}
