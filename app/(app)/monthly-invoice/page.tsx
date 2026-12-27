import { notFound } from "next/navigation";
import { isDemo } from "@/lib/env";
import Link from "next/link";
import { today } from "@/lib/db";
import { formatEur } from "@/lib/domain/money";
import { parseUbl } from "@/lib/domain/ubl";
import { checkMonthlyInvoice } from "@/lib/domain/institutionCheck";
import { demoDeclarations, demoMonthlyInvoice, demoInstitutionContext, monthlyInvoiceUbl, type Variant } from "@/lib/demo/monthly";
import { Eur, Head, Status } from "@/components/ui";

const fmtH = (h: number) => `${h.toLocaleString("nl-NL")} h`;

export default async function MonthlyInvoice({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  if (!isDemo()) notFound();
  const sp = await searchParams;
  const variant: Variant = sp.variant === "discrepancy" ? "discrepancy" : "clean";
  const t = today();
  const decl = demoDeclarations(t);
  const inv = demoMonthlyInvoice(t, variant);
  const xml = monthlyInvoiceUbl(inv);
  const parsed = parseUbl(xml); // the institution's ERP reads the file, not our objects
  const result = checkMonthlyInvoice(parsed, demoInstitutionContext(t));

  return (
    <>
      <Head title="Monthly invoice (UBL)" sub="One declaration per worked day on the platform, one invoice per month for the institution: a header plus one line per day, as an e-invoice its own ERP can check line by line. Fictitious data." />
      <div className="tabs">
        <Link href="/monthly-invoice" className={variant === "clean" ? "on" : undefined}>Clean month</Link>
        <Link href="/monthly-invoice?variant=discrepancy" className={variant === "discrepancy" ? "on" : undefined}>Month with two errors</Link>
      </div>

      <div className="steps" style={{ marginBottom: 18 }}>
        <span className="done">1 · Each day: declaration approved by the institution</span>
        <span className="done">2 · Month end: one invoice, issued at the professional’s akkoord</span>
        <span className="now">3 · Institution’s ERP: checks header and every line</span>
      </div>

      <h2 style={{ marginTop: 0 }}>1. On the platform: daily declarations</h2>
      <p className="muted">One per shift, approved by the institution after check-out. These are proofs of work, not invoices: no invoice number, no due date.</p>
      <div className="tbl">
        <table>
          <thead><tr><th>Date</th><th>Shift</th><th>Time</th><th className="num">Hours</th><th className="num">Rate</th><th>Night</th><th>Status</th></tr></thead>
          <tbody>
            {decl.map((d) => (
              <tr key={d.shiftId}>
                <td className="mono">{d.date}</td><td className="mono">{d.shiftId}</td><td className="mono">{d.start}–{d.end}</td>
                <td className="num">{fmtH(d.hours)}</td><td className="num"><Eur cents={d.rateCents} /></td>
                <td>{d.night ? "+2.5%" : ""}</td><td><span className="pill ok">Approved</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2>2. The monthly invoice: header and lines</h2>
      <div className="grid g3" style={{ marginBottom: 14 }}>
        <div className="card">
          <div className="muted">Invoice</div>
          <div style={{ font: "700 20px var(--f-head)" }}>{inv.number}</div>
          <div className="muted mono">issued {inv.issueDate} · due {inv.dueDate}</div>
          <div className="muted mono">period {inv.periodStart} → {inv.periodEnd}</div>
        </div>
        <div className="card">
          <div className="muted">From → to</div>
          <div>{inv.supplier.tradeName} <span className="muted">(KvK {inv.supplier.kvk})</span></div>
          <div>→ {inv.customer.name} <span className="muted">(KvK {inv.customer.kvk})</span></div>
          <div className="muted mono">PO {inv.orderReference} · cost center {inv.costCenter}</div>
        </div>
        <div className="card">
          <div className="muted">Total</div>
          <div style={{ font: "700 22px var(--f-head)" }}>{formatEur(inv.totalCents)}</div>
          <div className="muted">{inv.lines.length} lines · VAT exempt (art. 11-1-g Wet OB)</div>
          <div style={{ marginTop: 8 }}><a className="btn" href={`/monthly-invoice/ubl?variant=${variant}`}>Download UBL (Peppol)</a></div>
        </div>
      </div>
      <div className="tbl">
        <table>
          <thead><tr><th>#</th><th>Date</th><th>Shift (item id)</th><th>Description</th><th className="num">Hours</th><th className="num">Price</th><th className="num">Amount</th></tr></thead>
          <tbody>
            {inv.lines.map((l) => (
              <tr key={l.id}>
                <td className="mono">{l.id}</td><td className="mono">{l.date}</td><td className="mono">{l.shiftId}</td>
                <td>{l.description}<div className="muted">{l.note}</div></td>
                <td className="num">{fmtH(l.hours)}</td><td className="num"><Eur cents={l.unitPriceCents} /></td><td className="num"><Eur cents={l.netCents} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <details style={{ margin: "10px 0" }}>
        <summary>Show the UBL file</summary>
        <pre className="xml">{xml}</pre>
      </details>

      <h2>3. In the institution’s ERP</h2>
      <p className="muted">The file is read back as any Peppol-capable ERP would, then matched against the institution’s own records: its purchase order and the hours it approved on the platform.</p>
      <div className={`flash ${result.decision === "READY" ? "ok" : "err"}`}>
        {result.decision === "READY"
          ? <>Ready for approval: all {parsed.lines.length} lines match approved hours. {formatEur(result.approvedCents)} to pay to the professional by {inv.dueDate}.</>
          : <>Blocked: {result.lines.filter((l) => l.status === "FAIL").length} line(s) do not match. {formatEur(result.disputedCents)} disputed, {formatEur(result.approvedCents)} matches. The institution asks the professional for a corrected invoice.</>}
      </div>
      <div className="grid g2">
        <section className="card">
          <h3 style={{ marginTop: 0 }}>Header checks</h3>
          <div className="checks">
            {result.header.map((h) => (
              <div className="check" key={h.id}><Status value={h.status} /><strong className="lbl">{h.label}</strong><span>{h.message}</span></div>
            ))}
          </div>
        </section>
        <section className="card">
          <h3 style={{ marginTop: 0 }}>Line checks (three-way match per day)</h3>
          <div className="tbl" style={{ border: 0 }}>
            <table>
              <thead><tr><th>#</th><th>Date</th><th className="num">Invoiced</th><th className="num">Approved</th><th>Result</th></tr></thead>
              <tbody>
                {result.lines.map((l) => (
                  <tr key={l.line}>
                    <td className="mono">{l.line}</td><td className="mono">{l.date}</td>
                    <td className="num">{fmtH(l.invoicedHours)}</td><td className="num">{l.approvedHours === null ? "–" : fmtH(l.approvedHours)}</td>
                    <td><Status value={l.status} /> <span className={l.status === "PASS" ? "muted" : undefined}>{l.message}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
      <p className="muted" style={{ marginTop: 14 }}>CaredIn never handles this money: the institution pays the professional directly. Only the professional’s own invoice series and approval (akkoord) make this a legal invoice.</p>
    </>
  );
}
