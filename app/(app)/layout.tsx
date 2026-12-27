import { ensureSeeded } from "@/lib/bootstrap";
import { currentUser } from "@/lib/session";
import { users } from "@/lib/services/masterdata";
import { isDemo } from "@/lib/env";
import { can, roleLabel } from "@/lib/domain/permissions";
import { approvalQueue } from "@/lib/services/ap";
import { get, setting } from "@/lib/db";
import { Nav } from "@/components/Nav";
import { UserSwitch } from "@/components/UserSwitch";
import { resetDemoData } from "@/app/actions";
import { signOut } from "@/app/login/actions";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  await ensureSeeded();
  const me = await currentUser();
  const demo = isDemo();
  const n = async (sql: string) => (await get<{ n: number }>(sql))?.n ?? 0;
  const groups = [
    { title: "Overview", items: [{ href: "/", label: "Dashboard" }] },
    {
      title: "Purchase to pay",
      items: [
        { href: "/inbox", label: "Invoice inbox", count: await n("SELECT COUNT(*) AS n FROM ap_invoices WHERE status = 'EXCEPTION'"), tone: "crit" as const },
        { href: "/approvals", label: "My approvals", count: (await approvalQueue(me.id)).length, tone: "crit" as const },
        { href: "/payments", label: "Payment runs", count: await n("SELECT COUNT(*) AS n FROM ap_invoices WHERE status = 'APPROVED'"), tone: "n" as const },
        { href: "/purchase-orders", label: "Purchase orders" },
        { href: "/vendors", label: "Suppliers", count: await n("SELECT COUNT(*) AS n FROM vendors WHERE iban_verified = 0"), tone: "crit" as const },
      ],
    },
    {
      title: "Order to cash",
      items: [
        { href: "/receivables", label: "Receivables", count: await n("SELECT COUNT(*) AS n FROM ar_invoices WHERE paid_at IS NULL AND final_notice_at IS NOT NULL"), tone: "crit" as const },
        { href: "/receivables/professionals", label: "Professionals' invoices" },
        ...(demo ? [{ href: "/monthly-invoice", label: "Monthly invoice (UBL)" }] : []),
      ],
    },
    {
      title: "Bank & ledger",
      items: [
        { href: "/bank", label: "Bank reconciliation", count: await n("SELECT COUNT(*) AS n FROM bank_transactions WHERE status IN ('UNMATCHED','SUGGESTED')"), tone: "crit" as const },
        { href: "/ledger", label: "Ledger & VAT" },
        { href: "/audit", label: "Audit trail" },
        ...(can(me.role, "users:manage") ? [{ href: "/users", label: "Users and roles" }] : []),
      ],
    },
  ];
  return (
    <div className="shell">
      <aside className="side">
        <div className="brand">CaredIn Finance Hub<small>{await setting("company_name", "CaredIn B.V.")}{demo ? " · demo" : ""}</small></div>
        <Nav groups={groups} />
        <div className="who">
          {demo ? (
            <UserSwitch users={await users()} current={me.id} />
          ) : (
            <>
              <div>Signed in as <strong>{me.name}</strong><br />{roleLabel(me.role)}</div>
              <p style={{ margin: "8px 0" }}><a href="/account">Change password</a></p>
              <form action={signOut}>
                <button className="btn" type="submit" style={{ width: "100%", justifyContent: "center" }}>Sign out</button>
              </form>
            </>
          )}
          {demo && process.env.DEMO_RESET === "1" && (
            <form action={resetDemoData} style={{ marginTop: 10 }}>
              <button className="btn" type="submit" style={{ width: "100%", justifyContent: "center" }}>Reset demo data</button>
            </form>
          )}
        </div>
      </aside>
      <main className="main">
        {demo && <div className="flash" role="note" style={{ background: "var(--warn-bg)", color: "var(--warn)" }}><strong>Demo.</strong> Every name, invoice and amount here is fictitious. Do not enter real data.</div>}
        {children}
      </main>
    </div>
  );
}
