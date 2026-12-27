// Supabase Auth, server side only. The session lives in HTTP-only cookies; the
// browser never talks to Supabase directly.

import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { supabaseConfig } from "./mode";
import type { Identity } from "./resolve";

export async function supabaseServer() {
  const { url, anonKey } = supabaseConfig();
  const jar = await cookies();
  return createServerClient(url, anonKey, {
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (list) => {
        try {
          for (const { name, value, options } of list) jar.set(name, value, options);
        } catch {
          // Pages cannot set cookies; the middleware refreshes the session instead.
        }
      },
    },
  });
}

/** The signed-in person according to Supabase (checked with the auth server, not just read from the cookie). */
export async function supabaseIdentity(): Promise<Identity | null> {
  const { data, error } = await (await supabaseServer()).auth.getUser();
  if (error || !data.user?.email) return null;
  return { authId: data.user.id, email: data.user.email, emailVerified: Boolean(data.user.email_confirmed_at) };
}
