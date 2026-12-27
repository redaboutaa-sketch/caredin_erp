import { transactions, openItemsForManualMatch } from "@/lib/services/bank";
import { isDemo } from "@/lib/env";
import { writebacks } from "@/lib/services/writeback";
import { uploadStatement, simulateStatement, confirmMatch, matchByHand, ignoreTx, releaseReport, retryReport } from "@/app/actions";
import { all } from "@/lib/db";
import { formatEur } from "@/lib/domain/money";
import { formatIban } from "@/lib/domain/iban";
import { Eur, Flash, Head, Status } from "@/components/ui";

export default async function Bank({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const txs = await transactions();
  const review = txs.filter((t) => t.status === "SUGGESTED" || t.status === "UNMATCHED");
  const done = txs.filter((t) => t.status === "MATCHED" || t.status === "IGNORED");
  const items = await openItemsForManualMatch();
  const reports = await writebacks();
  const REPORT: Record<string, [string, string]> = {
    AWAITING_RELEASE: ["waiting for a person", "warn"], PENDING: ["in the queue", "info"], SENT: ["reported", "ok"],
    REFUSED: ["refused by the platform", "crit"], NOT_SENT: ["not reported", "warn"], STOPPED: ["stopped after repeated failures", "crit"],
  };
  const statements = await all<{ statement_id: string; iban: string; from_date: string; to_date: string; closing_cents: number; file_name: string }>(
    "SELECT * FROM bank_statements ORDER BY to_date DESC, imported_at DESC",
  );
  return (
    <>
      <Head title="Bank reconciliation" sub="Import the daily CAMT.053 statement from the bank. Each line is matched to a payment run, a supplier invoice, a customer invoice or bank charges; sure matches are booked straight away." />
      <Flash ok={sp.ok} error={sp.error} />

      <div className="grid g2" style={{ marginBottom: 18 }}>
        <form action={uploadStatement} className="card">
          <h3 style={{ marginTop: 0 }}>Import a statement</h3>
          <div className="row">
            <input id="file" name="file" type="file" accept=".xml" aria-label="CAMT.053 file" required />
            <button className="btn primary" type="submit">Import and match</button>
          </div>
        </form>
        {isDemo() && <form action={simulateStatement} className="card">
          <h3 style={{ marginTop: 0 }}>Demo: simulate the bank</h3>
          <p className="muted">Creates the statement the bank would send after the open payment runs and card charges, plus two customer payments.</p>
          <button className="btn" type="submit">Generate and import today’s statement</button>
        </form>}
      </div>

      <h2>To review ({review.length})</h2>
      <div className="tbl">
        <table>
          <thead><tr><th>Date</th><th>Counterparty</th><th>Description</th><th className="num">Amount</th><th>Proposal</th><th>Action</th></tr></thead>
          <tbody>
            {review.length === 0 && <tr><td colSpan={6} className="muted">Every bank line is matched.</td></tr>}
            {review.map((t) => (
              <tr key={t.id}>
                <td className="mono">{t.booking_date}</td>
                <td>{t.counterparty_name}{t.counterparty_iban ? <div className="muted mono">{formatIban(t.counterparty_iban)}</div> : null}</td>
                <td className="muted">{t.remittance}</td>
                <td className="num"><Eur cents={t.amount_cents} /></td>
                <td>
                  <Status value={t.status} />
                  <div>{t.match_label ?? (t.match_type === "BANK_FEE" ? "Bank charges" : "")}</div>
                  <div className="muted">{t.match_reason}{t.match_confidence ? ` · ${Math.round(t.match_confidence * 100)}%` : ""}</div>
                </td>
                <td style={{ minWidth: 260 }}>
                  {t.status === "SUGGESTED" && (
                    <form action={confirmMatch} style={{ marginBottom: 6 }}><input type="hidden" name="tx" value={t.id} /><button className="btn primary" type="submit">Confirm</button></form>
                  )}
                  <form action={matchByHand} className="row" style={{ marginBottom: 6 }}>
                    <input type="hidden" name="tx" value={t.id} />
                    <select name="target" aria-label="Match with" defaultValue="">
                      <option value="">Match with…</option>
                      {t.amount_cents < 0
                        ? items.ap.map((i) => <option key={i.id} value={`AP_INVOICE:${i.id}`}>{i.label} · {formatEur(i.gross_cents)}</option>)
                        : items.ar.map((i) => <option key={i.id} value={`AR_INVOICE:${i.id}`}>{i.label} · {formatEur(i.gross_cents)}</option>)}
                      {t.amount_cents < 0 && <option value="BANK_FEE:">Bank charges</option>}
                    </select>
                    <button className="btn" type="submit">Book</button>
                  </form>
                  <form action={ignoreTx}><input type="hidden" name="tx" value={t.id} /><button className="btn" type="submit">Set aside</button></form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {reports.length > 0 && (
        <>
          <h2>Payments reported to the platform</h2>
          <p className="muted">A payment received for one of CaredIn's own invoices is reported to the platform, so nobody ticks “paid” there by hand. A match made by the machine waits here for a person. Only full payments are reported.</p>
          <div className="tbl">
            <table>
              <thead><tr><th>Invoice</th><th>Institution</th><th>Paid on</th><th className="num">Amount</th><th>Report</th><th>Action</th></tr></thead>
              <tbody>
                {reports.map((w) => (
                  <tr key={w.id}>
                    <td className="mono">{w.invoice_number}</td>
                    <td>{w.customer_name}</td>
                    <td className="mono">{w.paid_at}</td>
                    <td className="num"><Eur cents={w.amount_cents} /></td>
                    <td>
                      <span className={`pill ${REPORT[w.status][1]}`}>{REPORT[w.status][0]}</span>
                      {w.last_error && <div className="muted">{w.last_error}{w.status === "PENDING" && w.next_attempt_at ? ` · next try ${w.next_attempt_at.slice(11, 16)} UTC` : ""}</div>}
                    </td>
                    <td>
                      {w.status === "AWAITING_RELEASE" && <form action={releaseReport}><input type="hidden" name="id" value={w.id} /><button className="btn primary" type="submit">Report to the platform</button></form>}
                      {w.status === "STOPPED" && <form action={retryReport}><input type="hidden" name="id" value={w.id} /><button className="btn" type="submit">Try again</button></form>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <h2>Matched</h2>
      <div className="tbl">
        <table>
          <thead><tr><th>Date</th><th>Counterparty</th><th>Matched with</th><th>How</th><th className="num">Amount</th></tr></thead>
          <tbody>
            {done.map((t) => (
              <tr key={t.id}>
                <td className="mono">{t.booking_date}</td>
                <td>{t.counterparty_name}</td>
                <td>{t.status === "IGNORED" ? <Status value="IGNORED" /> : t.match_label ?? (t.match_type === "BANK_FEE" ? "Bank charges" : "")}</td>
                <td className="muted">{t.match_reason}</td>
                <td className="num"><Eur cents={t.amount_cents} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2>Statements</h2>
      <div className="tbl">
        <table>
          <thead><tr><th>Statement</th><th>Account</th><th>Period</th><th>File</th><th className="num">Closing balance</th></tr></thead>
          <tbody>
            {statements.map((s) => (
              <tr key={s.statement_id}><td className="mono">{s.statement_id}</td><td className="mono">{formatIban(s.iban)}</td><td className="mono">{s.from_date} → {s.to_date}</td><td className="muted">{s.file_name}</td><td className="num"><Eur cents={s.closing_cents} /></td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
