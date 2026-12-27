import { currentUser } from "@/lib/session";
import { authMode } from "@/lib/auth/mode";
import { roleLabel } from "@/lib/domain/permissions";
import { changePassword } from "@/app/login/actions";
import { Head } from "@/components/ui";

const ERRORS: Record<string, string> = {
  short: "Choose a password of at least 12 characters.",
  mismatch: "The two passwords are not the same.",
  failed: "The password could not be changed. Sign in again and retry.",
};

export default async function Account({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const me = await currentUser();
  const sp = await searchParams;
  return (
    <>
      <Head title="My account" sub={`${me.name} · ${me.email} · ${roleLabel(me.role)}. Your role is set by the owner.`} />
      {sp.error && <div className="flash err" role="alert">{ERRORS[sp.error] ?? "Something went wrong."}</div>}
      {sp.ok && <div className="flash ok" role="status">Password changed.</div>}
      {authMode() === "supabase" ? (
        <form action={changePassword} className="card" style={{ display: "grid", gap: 10, maxWidth: 380 }}>
          <label>New password (12 characters or more)<input name="password" type="password" autoComplete="new-password" minLength={12} required /></label>
          <label>Again<input name="again" type="password" autoComplete="new-password" minLength={12} required /></label>
          <button className="btn primary" type="submit" style={{ justifyContent: "center" }}>Save password</button>
        </form>
      ) : (
        <p className="muted">The demo has no personal accounts: switch role in the menu.</p>
      )}
    </>
  );
}
