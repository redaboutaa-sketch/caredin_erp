// How people are identified.
// - "supabase": personal login (e-mail and password) through Supabase Auth. Always in production.
// - "demo": no accounts; a role switcher on fictitious users, behind one shared password. Only on a demo installation.

import { appMode } from "../env";

export type AuthMode = "supabase" | "demo";

export function authMode(): AuthMode {
  return appMode() === "demo" ? "demo" : "supabase";
}

export function supabaseConfig(): { url: string; anonKey: string } {
  const url = process.env.SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY;
  if (!url || !anonKey) throw new Error("SUPABASE_URL and SUPABASE_ANON_KEY must be set for personal login");
  return { url, anonKey };
}
