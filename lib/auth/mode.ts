// How people are identified.
// - "supabase": personal login (e-mail and password) through Supabase Auth.
// - "demo": no accounts; a role switcher on fictitious users, behind one shared password.
// Production uses personal login unless AUTH_MODE=demo is set on purpose (demo server).

export type AuthMode = "supabase" | "demo";

export function authMode(): AuthMode {
  const mode = process.env.AUTH_MODE ?? (process.env.NODE_ENV === "production" ? "supabase" : "demo");
  if (mode !== "supabase" && mode !== "demo") throw new Error(`AUTH_MODE must be "supabase" or "demo", not "${mode}"`);
  return mode;
}

export function supabaseConfig(): { url: string; anonKey: string } {
  const url = process.env.SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY;
  if (!url || !anonKey) throw new Error("SUPABASE_URL and SUPABASE_ANON_KEY must be set for personal login");
  return { url, anonKey };
}
