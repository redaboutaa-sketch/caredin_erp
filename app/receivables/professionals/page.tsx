import { zzpMonitor } from "@/lib/services/ar";
import { importAr } from "@/app/actions";
import { Eur, Flash, Head } from "@/components/ui";

export default async function Professionals({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const m = await zzpMonitor();
  return (
    <>
      <Head title="Professionals' invoices" sub="Read-only view of the invoices professionals send to institutions through the platform. CaredIn never collects or pays this money (Wet DBA, terms art. 4.6): this screen only shows where payments are late so the platform can nudge." />
      <Flash ok={sp.ok} error={sp.error} />
      <form action={importAr} className="card row" style={{ marginBottom: 18 }}>
        <input type="hidden" name="kind" value="zzp" />
        <input id="zzp-file" name="file" type="file" accept=".csv,text/csv" aria-label="CSV file" required />
        <button className="btn primary" type="submit">Import platform export</button>
        <span className="muted">{m.waitingForAkkoord} approved declaration(s) still wait for the professional’s own approval (akkoord) before an invoice exists.</span>
      </form>

      <h2 style={{ marginTop: 0 }}>Payment behaviour per institution</h2>
      <div className="tbl">
        <table>
          <thead><tr><th>Institution</th><th className="num">Open</th><th className="num">Overdue</th><th className="num">Overdue amount</th><th className="num">Paid</th><th className="num">Avg. days to pay</th></tr></thead>
          <tbody>
            {m.institutions.map((i) => (
              <tr key={i.institution}>
                <td>{i.institution}</td><td className="num">{i.open}</td>
                <td className="num">{i.overdue ? <span className="pill crit">{i.overdue}</span> : 0}</td>
                <td className="num"><Eur cents={i.overdueCents} /></td><td className="num">{i.paid}</td>
                <td className="num">{i.avgDaysToPay ?? "–"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2>Invoices</h2>
      <div className="tbl">
        <table>
          <thead><tr><th>Invoice</th><th>Professional</th><th>Institution</th><th>Issued</th><th>Due</th><th className="num">Amount</th><th>Payment</th></tr></thead>
          <tbody>
            {m.invoices.map((r: any) => (
              <tr key={r.id}>
                <td className="mono">{r.accepted_at ? r.invoice_number : <span className="muted">not issued yet</span>}{r.kind === "VERZAMELFACTUUR" && <div className="muted">bundled</div>}</td>
                <td>{r.professional}</td><td>{r.institution}</td>
                <td className="mono">{r.accepted_at ?? "–"}</td><td className="mono">{r.due_date ?? "–"}</td>
                <td className="num"><Eur cents={r.amount_cents} /></td>
                <td>
                  {r.paid_at ? <span className="pill ok">Paid {r.paid_at} · confirmed by {r.paid_confirmed_by === "EMPLOYER" ? "institution" : "professional"}</span>
                    : r.overdueDays > 0 ? <span className="pill crit">{r.overdueDays} days late</span>
                    : r.accepted_at ? <span className="pill">Open</span> : <span className="pill warn">Waiting for akkoord</span>}
                  {r.collection_needed ? <div className="pill crit" style={{ marginTop: 4 }}>Collection signal</div> : null}
                  {r.factored_to && <div className="muted">Factored to {r.factored_to}</div>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
