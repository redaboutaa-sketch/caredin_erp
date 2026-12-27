import { isDemo } from "@/lib/env";
import Link from "next/link";
import { receivables } from "@/lib/services/ar";
import { importAr, dunning } from "@/app/actions";
import { Eur, Flash, Head, Status } from "@/components/ui";

const NEXT: Record<string, string> = { REMINDER: "Payment reminder", NOTICE: "Notice (aanmaning)", FINAL_NOTICE: "14-day letter with collection costs" };

export default async function Receivables({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const rows = await receivables();
  const due = rows.filter((r) => r.nextAction);
  return (
    <>
      <Head title="Receivables" sub="CaredIn's own platform-fee invoices (ServiceFactuur, CS-numbers), imported from the platform. Payments are found on the bank statement, so nobody ticks “paid” by hand.">
        <a className="btn" href="/receivables/export">Export paid status for the platform</a>
      </Head>
      <Flash ok={sp.ok} error={sp.error} />

      <div className="grid g2" style={{ marginBottom: 18 }}>
        <form action={importAr} className="card">
          <h3 style={{ marginTop: 0 }}>Import platform export</h3>
          <p className="muted">CSV with the ServiceFactuur fields (format in <code>docs/03-interface-caredin.md</code>{isDemo() && <>; sample <Link href="/samples">service-facturen.csv</Link></>}).</p>
          <input type="hidden" name="kind" value="service" />
          <div className="row"><input id="ar-file" name="file" type="file" accept=".csv,text/csv" aria-label="CSV file" required /><button className="btn primary" type="submit">Import</button></div>
        </form>
        <form action={dunning} className="card">
          <h3 style={{ marginTop: 0 }}>Dunning due today</h3>
          <p className="muted">Same schedule as the platform: reminder at due+1, notice at due+14, 14-day letter at due+28 with statutory collection costs. After that a person decides.</p>
          <button className="btn" type="submit" disabled={due.length === 0}>Record {due.length} letter(s)</button>
        </form>
      </div>

      <div className="tbl">
        <table>
          <thead><tr><th>Invoice</th><th>Institution</th><th>Date</th><th>Due</th><th className="num">Hours</th><th className="num">Amount</th><th>Status</th><th>Next step</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="mono">{r.invoice_number}</td>
                <td>{r.customer_name}</td>
                <td className="mono">{r.invoice_date}</td>
                <td className="mono">{r.due_date}{r.daysLate > 0 && <div className="muted">{r.daysLate} days late</div>}</td>
                <td className="num">{r.hours}</td>
                <td className="num"><Eur cents={r.gross_cents} /></td>
                <td><Status value={r.phase} />{r.paid_at && <div className="muted">{r.paid_at} · {r.paid_source === "BANK" ? "bank" : "platform"}</div>}</td>
                <td className="muted">
                  {r.nextAction ? NEXT[r.nextAction] : r.phase === "COLLECTION" ? <>Hand over? Costs <Eur cents={r.collectionCostsCents} /></> : ""}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
