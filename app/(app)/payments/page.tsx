import Link from "next/link";
import { paymentProposal, paymentRuns } from "@/lib/services/payments";
import { createRun } from "@/app/actions";
import { currentUser } from "@/lib/session";
import { today } from "@/lib/db";
import { Eur, Flash, Head, Status } from "@/components/ui";

export default async function Payments({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const me = await currentUser();
  const date = sp.date ?? today();
  const horizon = Number(sp.horizon ?? "14");
  const p = await paymentProposal(date, horizon);
  const runs = await paymentRuns();
  const allowed = ["FINANCE_MANAGER", "OWNER"].includes(me.role);
  return (
    <>
      <Head title="Payment runs" sub="Approved invoices paid by bank transfer are grouped into one SEPA file (pain.001) that you upload in the bank. Card and direct-debit invoices are settled by the bank statement." />
      <Flash ok={sp.ok} error={sp.error} />

      <form className="card form" style={{ marginBottom: 14 }}>
        <label>Execution date<input id="date" name="date" type="date" defaultValue={date} /></label>
        <label>Pay invoices due within (days)<input id="horizon" name="horizon" type="number" min={0} defaultValue={horizon} /></label>
        <button className="btn" type="submit">Refresh proposal</button>
      </form>

      <form action={createRun}>
        <input type="hidden" name="date" value={date} />
        <div className="tbl">
          <table>
            <thead><tr><th></th><th>Supplier</th><th>Due</th><th className="num">Amount</th></tr></thead>
            <tbody>
              {p.selected.length === 0 && <tr><td colSpan={4} className="muted">No approved transfer invoice is due within the horizon.</td></tr>}
              {p.selected.map((i) => (
                <tr key={i.id}>
                  <td><input type="checkbox" name="invoice" value={i.id} defaultChecked aria-label={`Pay ${i.vendorName}`} /></td>
                  <td><Link href={`/invoices/${i.id}`}>{i.vendorName}</Link></td>
                  <td className="mono">{i.dueDate}</td>
                  <td className="num"><Eur cents={i.grossCents} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="row" style={{ margin: "12px 0 4px" }}>
          <button className="btn primary" type="submit" disabled={!allowed || p.selected.length === 0}>Create payment run · <Eur cents={p.totalCents} /></button>
          {!allowed && <span className="muted">Only the finance manager or the owner creates payment runs (switch role at the bottom left).</span>}
        </div>
      </form>

      {p.excluded.length > 0 && (
        <>
          <h2>Not in this run</h2>
          <div className="tbl">
            <table>
              <thead><tr><th>Supplier</th><th>Reason</th><th>Due</th><th className="num">Amount</th></tr></thead>
              <tbody>
                {p.excluded.map(({ invoice: i, reason }) => (
                  <tr key={i.id}><td><Link href={`/invoices/${i.id}`}>{i.vendorName}</Link></td><td className="muted">{reason}</td><td className="mono">{i.dueDate}</td><td className="num"><Eur cents={i.grossCents} /></td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <h2>History</h2>
      <div className="tbl">
        <table>
          <thead><tr><th>Reference</th><th>Execution</th><th>Created by</th><th className="num">Invoices</th><th className="num">Total</th><th>Status</th><th>SEPA file</th></tr></thead>
          <tbody>
            {runs.map((r) => (
              <tr key={r.id}>
                <td className="mono">{r.reference}</td>
                <td className="mono">{r.execution_date}</td>
                <td>{r.creator}</td>
                <td className="num">{r.paid}/{r.item_count} paid</td>
                <td className="num"><Eur cents={r.total_cents} /></td>
                <td><Status value={r.status} /></td>
                <td><a href={`/payments/${r.id}/sepa`}>Download pain.001</a></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
