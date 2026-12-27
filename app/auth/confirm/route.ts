// Landing point of the links in invitation and password-reset e-mails: checks
// the one-time token, opens the session and sends the person on.
import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { authMode } from "@/lib/auth/mode";
import { supabaseServer } from "@/lib/auth/supabase";

const TYPES: EmailOtpType[] = ["invite", "recovery", "email", "signup", "magiclink"];

export async function GET(req: NextRequest) {
  const url = req.nextUrl;
  const to = (path: string) => NextResponse.redirect(new URL(path, process.env.APP_URL ?? url.origin));
  if (authMode() !== "supabase") return to("/");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;
  if (!tokenHash || !type || !TYPES.includes(type)) return to("/login?error=link");
  const { error } = await (await supabaseServer()).auth.verifyOtp({ type, token_hash: tokenHash });
  if (error) return to("/login?error=link");
  // Only local paths: never redirect to another site.
  const next = url.searchParams.get("next") ?? "";
  return to(type === "invite" || type === "recovery" || !/^\/[a-z]/.test(next) ? "/account" : next);
}
