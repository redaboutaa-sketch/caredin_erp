import Link from "next/link";
import { dashboard } from "@/lib/services/kpi";
import { listInvoices } from "@/lib/services/ap";
import { Eur, Flash, Head, Status } from "@/components/ui";
import { formatEur } from "@/lib/domain/money";
import { today } from "@/lib/db";

export default async function Dashboard({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const k = await dashboard();
  const exceptions = (await listInvoices("EXCEPTION")).slice(0, 6);
  const maxAging = Math.max(1, ...k.aging.flatMap((a) => [a.ap, a.ar]));
  return (
    <>
      <Head title="Finance dashboard" sub={`Position on ${today()}. Payables, receivables and the bank in one place, fed by the platform exports and the bank statement.`} />

      <Flash ok={sp.ok} error={sp.error} />
      <div className="tiles">
        <div className="tile"><div className="l">Open payables</div><div className="v">{formatEur(k.openAp)}</div><div className="h muted">{formatEur(k.overdueAp)} overdue</div></div>
        <div className="tile"><div className="l">To pay in the next 7 days</div><div className="v">{formatEur(k.dueSoon)}</div><div className="h"><Link href="/payments">Prepare payment run</Link></div></div>
        <div className="tile"><div className="l">Touchless invoices</div><div className="v">{k.touchlessRate}%</div><div className="h muted">approved with no manual step</div></div>
        <div className="tile"><div className="l">Receipt to approval</div><div className="v">{k.cycleDays} days</div><div className="h muted">{k.onTimeRate}% of invoices paid on time</div></div>
        <div className="tile"><div className="l">Open receivables</div><div className="v">{formatEur(k.openAr)}</div><div className="h muted">{formatEur(k.overdueAr)} overdue · DSO {k.dso} days</div></div>
        <div className="tile"><div className="l">Bank lines booked without a person</div><div className="v">{k.bankAutoRate}%</div><div className="h">{k.bankOpen ? <Link href="/bank">{k.bankOpen} to review</Link> : <span className="muted">nothing to review</span>}</div></div>
      </div>

      <div className="grid g2">
        <section className="card">
          <h2 style={{ marginTop: 0 }}>Work queues</h2>
          <div className="tbl" style={{ border: 0 }}>
            <table>
              <tbody>
                <tr><td><Link href="/inbox?status=EXCEPTION">Invoices with a failed control</Link></td><td className="num"><span className={`pill ${k.exceptions ? "crit" : "ok"}`}>{k.exceptions}</span></td></tr>
                <tr><td><Link href="/inbox?status=PENDING_APPROVAL">Invoices awaiting approval</Link></td><td className="num"><span className={`pill ${k.pendingApproval ? "warn" : "ok"}`}>{k.pendingApproval}</span></td></tr>
                <tr><td><Link href="/payments">Approved, not yet in a payment run</Link></td><td className="num"><span className="pill accent">{k.counts.APPROVED ?? 0}</span></td></tr>
                <tr><td><Link href="/bank">Bank lines to review</Link></td><td className="num"><span className={`pill ${k.bankOpen ? "warn" : "ok"}`}>{k.bankOpen}</span></td></tr>
              </tbody>
            </table>
          </div>
        </section>

        <section className="card">
          <h2 style={{ marginTop: 0 }}>Ageing</h2>
          <div className="tbl" style={{ border: 0 }}>
            <table>
              <thead><tr><th>Days past due</th><th>Payables</th><th className="num">Receivables</th></tr></thead>
              <tbody>
                {k.aging.map((a) => (
                  <tr key={a.label}>
                    <td>{a.label}</td>
                    <td style={{ minWidth: 140 }}>
                      <div className="bar" title={formatEur(a.ap)}><i style={{ width: `${(a.ap / maxAging) * 100}%` }} /></div>
                      <span className="muted mono">{formatEur(a.ap)}</span>
                    </td>
                    <td className="num"><Eur cents={a.ar} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <h2>Exceptions to resolve</h2>
      <div className="tbl">
        <table>
          <thead><tr><th>Supplier</th><th>Invoice</th><th>Failed control</th><th className="num">Amount</th><th>Status</th></tr></thead>
          <tbody>
            {exceptions.length === 0 && <tr><td colSpan={5} className="muted">No exceptions. Every invoice passed its controls.</td></tr>}
            {exceptions.map((i) => {
              const failed = (JSON.parse(i.checks_json ?? "[]") as { status: string; message: string }[]).filter((c) => c.status === "FAIL");
              return (
                <tr key={i.id}>
                  <td>{i.vendor_name ?? <span className="muted">{i.vendor_name_raw} (unknown)</span>}</td>
                  <td><Link href={`/invoices/${i.id}`}>{i.invoice_number}</Link></td>
                  <td>{failed.map((c) => c.message).join("; ")}</td>
                  <td className="num"><Eur cents={i.gross_cents} /></td>
                  <td><Status value={i.status} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <h2>Spend against budget (year to date)</h2>
      <div className="tbl">
        <table>
          <thead><tr><th>Cost center</th><th>Used</th><th className="num">Spent</th><th className="num">Annual budget</th></tr></thead>
          <tbody>
            {k.spendByCostCenter.map((c) => (
              <tr key={c.code}>
                <td>{c.name} <span className="muted mono">{c.code}</span></td>
                <td style={{ minWidth: 160 }}><div className="bar"><i style={{ width: `${Math.min(100, (c.spend / Math.max(1, c.budget)) * 100)}%` }} /></div></td>
                <td className="num"><Eur cents={c.spend} /></td>
                <td className="num"><Eur cents={c.budget} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
