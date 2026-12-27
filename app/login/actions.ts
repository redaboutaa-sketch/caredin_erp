"use server";

import { redirect } from "next/navigation";
import { authMode } from "@/lib/auth/mode";
import { supabaseServer } from "@/lib/auth/supabase";
import { resolveUser } from "@/lib/auth/resolve";
import { recordSignIn } from "@/lib/services/users";
import { audit } from "@/lib/services/audit";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

export async function signIn(form: FormData) {
  if (authMode() !== "supabase") redirect("/");
  const email = str(form, "email").toLowerCase();
  const password = String(form.get("password") ?? "");
  const supabase = await supabaseServer();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  // One message for a wrong e-mail and a wrong password: do not reveal which accounts exist.
  if (error || !data.user?.email) redirect("/login?error=credentials");
  const resolved = await resolveUser({ authId: data.user.id, email: data.user.email, emailVerified: Boolean(data.user.email_confirmed_at) });
  if (!resolved.user) {
    await supabase.auth.signOut();
    await audit(null, "SIGN_IN_REFUSED", "user", null, { email, reason: resolved.denied });
    redirect("/login?error=no-access");
  }
  await recordSignIn(resolved.user.id);
  redirect("/");
}

export async function signOut() {
  if (authMode() === "supabase") await (await supabaseServer()).auth.signOut();
  redirect("/login");
}

/** Sends a link to choose a new password. The answer is the same whether or not the address is known. */
export async function requestPasswordReset(form: FormData) {
  if (authMode() !== "supabase") redirect("/");
  const email = str(form, "email").toLowerCase();
  const base = process.env.APP_URL;
  if (email && base) {
    await (await supabaseServer()).auth.resetPasswordForEmail(email, { redirectTo: `${base.replace(/\/$/, "")}/auth/confirm?next=/account` });
  }
  redirect("/login?sent=1");
}

export async function changePassword(form: FormData) {
  if (authMode() !== "supabase") redirect("/");
  const password = String(form.get("password") ?? "");
  if (password.length < 12) redirect("/account?error=short");
  if (password !== String(form.get("again") ?? "")) redirect("/account?error=mismatch");
  const { error } = await (await supabaseServer()).auth.updateUser({ password });
  if (error) redirect("/account?error=failed");
  redirect("/account?ok=1");
}
