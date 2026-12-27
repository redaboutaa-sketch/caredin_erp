import { redirect } from "next/navigation";
import { authMode } from "@/lib/auth/mode";
import { signIn, requestPasswordReset } from "./actions";

const ERRORS: Record<string, string> = {
  credentials: "Wrong e-mail address or password.",
  "no-access": "This account has no access to the Finance Hub. Ask the owner to add you or to reactivate your account.",
  link: "This link is no longer valid. Ask for a new one below.",
};

export default async function Login({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  if (authMode() !== "supabase") redirect("/");
  const sp = await searchParams;
  return (
    <main style={{ maxWidth: 380, margin: "12vh auto", padding: "0 16px" }}>
      <h1>CaredIn Finance Hub</h1>
      <p className="muted">Sign in with your own account. Everything you do here is recorded under your name.</p>
      {sp.error && <div className="flash err" role="alert">{ERRORS[sp.error] ?? "Sign-in failed."}</div>}
      {sp.sent && <div className="flash ok" role="status">If this address has an account, a link to choose a new password is on its way.</div>}
      <form action={signIn} className="card" style={{ display: "grid", gap: 10 }}>
        <label>E-mail address<input name="email" type="email" autoComplete="username" required /></label>
        <label>Password<input name="password" type="password" autoComplete="current-password" required /></label>
        <button className="btn primary" type="submit" style={{ justifyContent: "center" }}>Sign in</button>
      </form>
      <details style={{ marginTop: 16 }}>
        <summary>Forgot your password?</summary>
        <form action={requestPasswordReset} style={{ display: "grid", gap: 10, marginTop: 8 }}>
          <label>E-mail address<input name="email" type="email" autoComplete="username" required /></label>
          <button className="btn" type="submit" style={{ justifyContent: "center" }}>Send me a link</button>
        </form>
      </details>
    </main>
  );
}
