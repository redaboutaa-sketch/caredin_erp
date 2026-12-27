import { isDemo, pdfReadingEnabled } from "@/lib/env";
import Link from "next/link";
import { listInvoices } from "@/lib/services/ap";
import { uploadInvoice, manualInvoice } from "@/app/actions";
import { Eur, Flash, Head, Status } from "@/components/ui";
import { today } from "@/lib/db";

const TABS = [
  ["", "All"], ["EXCEPTION", "Exceptions"], ["PENDING_APPROVAL", "Awaiting approval"], ["APPROVED", "Approved"],
  ["SCHEDULED", "In payment run"], ["PAID", "Paid"], ["REJECTED", "Rejected"], ["DUPLICATE", "Duplicates"],
];
const SOURCE: Record<string, string> = { UBL: "E-invoice (UBL)", PDF_AI: "PDF read by AI", MANUAL: "Keyed in" };

export default async function Inbox({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const status = sp.status ?? "";
  const rows = await listInvoices(status || undefined);
  return (
    <>
      <Head title="Invoice inbox" sub="Every supplier invoice enters here: as a UBL e-invoice (Peppol), as a PDF read by AI, or keyed in by hand. Controls run on arrival." />
      <Flash ok={sp.ok} error={sp.error} />

      <div className="grid g2" style={{ marginBottom: 18 }}>
        <form action={uploadInvoice} className="card">
          <h3 style={{ marginTop: 0 }}>Upload an invoice</h3>
          <p className="muted">UBL 2.1 / Peppol BIS 3 (.xml) is read exactly. {pdfReadingEnabled() ? "A PDF is read by Claude; check the result before approving." : "PDF reading is switched off: key the invoice in by hand."}{isDemo() && <> Sample files are <Link href="/samples">here</Link>.</>}</p>
          <div className="row">
            <input id="file" name="file" type="file" accept=".xml,.pdf,application/pdf,text/xml" aria-label="Invoice file" required />
            <button className="btn primary" type="submit">Read and check</button>
          </div>
        </form>
        <form action={manualInvoice} className="card">
          <h3 style={{ marginTop: 0 }}>Key in a paper invoice</h3>
          <div className="form">
            <label>Supplier<input id="m-supplier" name="supplier" required /></label>
            <label>Invoice number<input id="m-number" name="number" required /></label>
            <label>Invoice date<input id="m-date" name="date" type="date" defaultValue={today()} required /></label>
            <label>Amount excl. VAT<input id="m-net" name="net" inputMode="decimal" placeholder="1.250,00" required /></label>
            <label>VAT %<select id="m-vat" name="vatPct" defaultValue="21"><option>21</option><option>9</option><option>0</option></select></label>
            <label>Country<input id="m-country" name="country" defaultValue="NL" maxLength={2} /></label>
            <label style={{ gridColumn: "1 / -1" }}>Description<input id="m-desc" name="description" /></label>
            <button className="btn" type="submit">Register</button>
          </div>
        </form>
      </div>

      <div className="tabs">
        {TABS.map(([s, label]) => <Link key={s} href={s ? `/inbox?status=${s}` : "/inbox"} className={s === status ? "on" : undefined}>{label}</Link>)}
      </div>
      <div className="tbl">
        <table>
          <thead><tr><th>Received</th><th>Supplier</th><th>Invoice</th><th>Channel</th><th>PO / contract</th><th>Due</th><th className="num">Amount</th><th>Status</th></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={8} className="muted">No invoices in this view.</td></tr>}
            {rows.map((i) => (
              <tr key={i.id}>
                <td className="muted mono">{i.received_at.slice(0, 10)}</td>
                <td>{i.vendor_name ?? <span className="muted">{i.vendor_name_raw} · unknown</span>}</td>
                <td><Link href={`/invoices/${i.id}`}>{i.invoice_number}</Link></td>
                <td className="muted">{SOURCE[i.source]}{i.extraction_confidence !== null && i.source === "PDF_AI" ? ` · ${Math.round(i.extraction_confidence * 100)}%` : ""}</td>
                <td className="mono">{i.po_number ?? <span className="muted">none</span>}</td>
                <td className="mono">{i.due_date}</td>
                <td className="num"><Eur cents={i.gross_cents} /></td>
                <td><Status value={i.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
