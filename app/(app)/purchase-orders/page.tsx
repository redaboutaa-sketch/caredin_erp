import { purchaseOrders, vendors, costCenters, glAccounts } from "@/lib/services/masterdata";
import { newPo } from "@/app/actions";
import { today } from "@/lib/db";
import { Eur, Flash, Head, Status } from "@/components/ui";

export default async function PurchaseOrders({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const pos = await purchaseOrders();
  return (
    <>
      <Head title="Purchase orders and contracts" sub="Every purchase is committed before the invoice arrives: a one-off PO with a budget, or a subscription contract with an expected monthly amount. Invoices are matched against them automatically." />
      <Flash ok={sp.ok} error={sp.error} />
      <div className="tbl">
        <table>
          <thead><tr><th>Number</th><th>Supplier</th><th>Description</th><th>Type</th><th>Cost center</th><th className="num">Amount</th><th className="num">Invoiced</th><th>Tolerance</th><th>Status</th></tr></thead>
          <tbody>
            {pos.map((p) => (
              <tr key={p.id}>
                <td className="mono">{p.number}</td><td>{p.vendor_name}</td><td>{p.description}</td>
                <td>{p.kind === "SUBSCRIPTION" ? "Monthly contract" : "One-off"}</td>
                <td className="mono">{p.cost_center}</td>
                <td className="num"><Eur cents={p.amount_cents} />{p.kind === "SUBSCRIPTION" && <span className="muted"> /month</span>}</td>
                <td className="num"><Eur cents={p.invoiced_cents} /><div className="muted">{p.invoice_count} invoice(s)</div></td>
                <td className="num">{p.tolerance_pct}%</td>
                <td><Status value={p.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2>New purchase order</h2>
      <form action={newPo} className="card form">
        <label>Supplier<select id="po-vendor" name="vendor" required>{(await vendors()).map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></label>
        <label>Type<select id="po-kind" name="kind"><option value="ONE_OFF">One-off</option><option value="SUBSCRIPTION">Monthly contract</option></select></label>
        <label>Amount excl. VAT<input id="po-amount" name="amount" inputMode="decimal" required /></label>
        <label>Tolerance %<input id="po-tol" name="tolerance" type="number" defaultValue={5} min={0} /></label>
        <label>Cost center<select id="po-cc" name="cc">{(await costCenters()).map((c) => <option key={c.code} value={c.code}>{c.code} {c.name}</option>)}</select></label>
        <label>Ledger account<select id="po-gl" name="gl">{(await glAccounts()).filter((a) => a.type === "EXPENSE").map((a) => <option key={a.code} value={a.code}>{a.code} {a.name}</option>)}</select></label>
        <label>Valid from<input id="po-from" name="from" type="date" defaultValue={today()} /></label>
        <label>Valid until<input id="po-to" name="to" type="date" /></label>
        <label style={{ gridColumn: "1 / -1" }}>Description<input id="po-desc" name="description" required /></label>
        <button className="btn primary" type="submit">Create</button>
      </form>
    </>
  );
}
