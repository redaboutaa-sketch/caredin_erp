import { vendors, glAccounts, costCenters } from "@/lib/services/masterdata";
import { newIban, verifyIban, newVendor } from "@/app/actions";
import { formatIban } from "@/lib/domain/iban";
import { Eur, Flash, Head, method } from "@/components/ui";

export default async function Vendors({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const list = await vendors();
  return (
    <>
      <Head title="Suppliers" sub="Supplier master data drives coding (ledger account, cost center, VAT) and payment. A bank-account change blocks payments until a second person has verified it by calling the supplier on a known number." />
      <Flash ok={sp.ok} error={sp.error} />
      <div className="tbl">
        <table>
          <thead><tr><th>Supplier</th><th>Country</th><th>Payment</th><th>IBAN</th><th>Default coding</th><th>PO required</th><th className="num">Spend</th><th>Bank account</th></tr></thead>
          <tbody>
            {list.map((v) => (
              <tr key={v.id}>
                <td>{v.name}{v.kvk && <div className="muted mono">KvK {v.kvk}</div>}</td>
                <td>{v.country}{v.country !== "NL" && <div className="muted">reverse charge</div>}</td>
                <td>{method(v.payment_method)}<div className="muted">{v.payment_terms_days} days</div></td>
                <td className="mono">{v.iban ? formatIban(v.iban) : <span className="muted">–</span>}</td>
                <td className="mono">{v.default_gl} · {v.default_cost_center}</td>
                <td>{v.po_required ? "Yes" : "No"}</td>
                <td className="num"><Eur cents={v.spend_cents} /><div className="muted">{v.invoice_count} invoices</div></td>
                <td style={{ minWidth: 230 }}>
                  {v.iban_verified ? (
                    <details>
                      <summary>Change IBAN</summary>
                      <form action={newIban} className="row" style={{ marginTop: 6 }}>
                        <input type="hidden" name="vendor" value={v.id} />
                        <input name="iban" placeholder="NL.." aria-label="New IBAN" required />
                        <button className="btn" type="submit">Save</button>
                      </form>
                    </details>
                  ) : (
                    <form action={verifyIban}>
                      <input type="hidden" name="vendor" value={v.id} />
                      <div className="pill crit" style={{ marginBottom: 6 }}>Changed {v.iban_changed_at?.slice(0, 10)}, not verified</div>
                      <button className="btn primary" type="submit">I called the supplier: verify</button>
                    </form>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2>New supplier</h2>
      <form action={newVendor} className="card form">
        <label>Name<input id="v-name" name="name" required /></label>
        <label>Country<input id="v-country" name="country" defaultValue="NL" maxLength={2} /></label>
        <label>KvK number<input id="v-kvk" name="kvk" /></label>
        <label>VAT number<input id="v-vat" name="vat" /></label>
        <label>IBAN<input id="v-iban" name="iban" /></label>
        <label>Payment<select id="v-method" name="method"><option value="TRANSFER">Bank transfer</option><option value="DIRECT_DEBIT">Direct debit</option><option value="CARD">Card</option></select></label>
        <label>Payment terms (days)<input id="v-terms" name="terms" type="number" defaultValue={30} min={0} /></label>
        <label>Default ledger account<select id="v-gl" name="gl">{(await glAccounts()).filter((a) => a.type === "EXPENSE").map((a) => <option key={a.code} value={a.code}>{a.code} {a.name}</option>)}</select></label>
        <label>Default cost center<select id="v-cc" name="cc">{(await costCenters()).map((c) => <option key={c.code} value={c.code}>{c.code} {c.name}</option>)}</select></label>
        <label className="row" style={{ display: "flex" }}><input type="checkbox" name="po" value="1" defaultChecked /> purchase order required</label>
        <button className="btn primary" type="submit">Create supplier</button>
      </form>
    </>
  );
}
