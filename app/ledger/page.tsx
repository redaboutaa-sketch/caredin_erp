import { journal, trialBalance, vatReturnFor } from "@/lib/services/ledger";
import { today } from "@/lib/db";
import { addDays } from "@/lib/domain/money";
import { Eur, Head } from "@/components/ui";

const SOURCE: Record<string, string> = { AP_INVOICE: "Supplier invoice", AP_PAYMENT: "Payment", AR_INVOICE: "Customer invoice", AR_RECEIPT: "Receipt", BANK_FEE: "Bank charges" };

export default async function Ledger({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const from = sp.from ?? addDays(today(), -90);
  const to = sp.to ?? today();
  const tb = await trialBalance(from, to);
  const vat = await vatReturnFor(from, to);
  const entries = await journal(40);
  const totD = tb.reduce((s, r) => s + r.debit, 0);
  const totC = tb.reduce((s, r) => s + r.credit, 0);
  return (
    <>
      <Head title="Ledger and VAT" sub="Every business event books its own entry: invoice, payment, receipt, bank charges. This is the hand-over to the accountant or to an accounting package (Exact Online, Moneybird) later." />
      <form className="card form" style={{ marginBottom: 14 }}>
        <label>From<input id="from" name="from" type="date" defaultValue={from} /></label>
        <label>To<input id="to" name="to" type="date" defaultValue={to} /></label>
        <button className="btn" type="submit">Show period</button>
      </form>

      <div className="grid g2">
        <section>
          <h2 style={{ marginTop: 0 }}>Trial balance</h2>
          <div className="tbl">
            <table>
              <thead><tr><th>Account</th><th className="num">Debit</th><th className="num">Credit</th></tr></thead>
              <tbody>
                {tb.map((r) => <tr key={r.code}><td>{r.code} {r.name}</td><td className="num"><Eur cents={r.debit} /></td><td className="num"><Eur cents={r.credit} /></td></tr>)}
                <tr><td><strong>Total</strong> {totD === totC ? <span className="pill ok">balanced</span> : <span className="pill crit">out of balance</span>}</td><td className="num"><strong><Eur cents={totD} /></strong></td><td className="num"><strong><Eur cents={totC} /></strong></td></tr>
              </tbody>
            </table>
          </div>
        </section>
        <section>
          <h2 style={{ marginTop: 0 }}>VAT return draft (aangifte omzetbelasting)</h2>
          <div className="tbl">
            <table>
              <thead><tr><th>Box</th><th>Description</th><th className="num">Base</th><th className="num">VAT</th></tr></thead>
              <tbody>
                {vat.boxes.map((b) => <tr key={b.box}><td className="mono">{b.box}</td><td>{b.label}</td><td className="num">{b.box === "5b" ? "" : <Eur cents={b.baseCents} />}</td><td className="num"><Eur cents={b.vatCents} /></td></tr>)}
                <tr><td className="mono">5g</td><td><strong>{vat.payableCents >= 0 ? "To pay" : "To reclaim"}</strong></td><td></td><td className="num"><strong><Eur cents={Math.abs(vat.payableCents)} /></strong></td></tr>
              </tbody>
            </table>
          </div>
          <p className="muted" style={{ marginTop: 8 }}>Foreign SaaS suppliers (Vercel, Anthropic, Azure…) are reverse charged: CaredIn declares the VAT in 4a/4b and deducts it in 5b.</p>
        </section>
      </div>

      <h2>Latest journal entries</h2>
      <div className="tbl">
        <table>
          <thead><tr><th>Date</th><th>Event</th><th>Description</th><th>Lines</th></tr></thead>
          <tbody>
            {entries.map((e) => (
              <tr key={e.id}>
                <td className="mono">{e.entry_date}</td>
                <td>{SOURCE[e.source_type] ?? e.source_type}</td>
                <td>{e.description}</td>
                <td className="mono" style={{ fontSize: 12 }}>
                  {e.lines.map((l, i) => <div key={i}>{l.debit_cents ? "D" : "C"} {l.account} <Eur cents={l.debit_cents || l.credit_cents} />{l.vat_box ? ` · ${l.vat_box}` : ""}</div>)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
