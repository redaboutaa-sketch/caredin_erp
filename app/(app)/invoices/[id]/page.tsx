import Link from "next/link";
import { notFound } from "next/navigation";
import { invoiceDetail, approvalStatus } from "@/lib/services/ap";
import { auditTrail } from "@/lib/services/audit";
import { glAccounts, costCenters, vendors } from "@/lib/services/masterdata";
import { currentUser } from "@/lib/session";
import { all } from "@/lib/db";
import { VAT_CODES } from "@/lib/domain/vat";
import { formatIban } from "@/lib/domain/iban";
import { approve, reject, saveCoding, recheck } from "@/app/actions";
import { Eur, Flash, Head, Status, roleLabel, method } from "@/components/ui";


export default async function InvoicePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const d = await invoiceDetail(id);
  if (!d) notFound();
  const me = await currentUser();
  const { invoice: inv, vendor, lines, checks, required, approvals, pos } = d;
  const editable = ["RECEIVED", "EXCEPTION", "PENDING_APPROVAL"].includes(inv.status);
  const canAct = await approvalStatus(id, me.id);
  const gl = (await glAccounts()).filter((a) => a.type === "EXPENSE");
  const cc = await costCenters();
  const trail = await auditTrail("ap_invoice", id);
  const entry = await all<{ account: string; name: string; debit_cents: number; credit_cents: number; vat_box: string | null; cost_center: string | null }>(
    `SELECT l.account, a.name, l.debit_cents, l.credit_cents, l.vat_box, l.cost_center FROM journal_lines l JOIN journal_entries e ON e.id = l.entry_id
     JOIN gl_accounts a ON a.code = l.account WHERE e.source_type = 'AP_INVOICE' AND e.source_id = ? ORDER BY l.debit_cents DESC`, id,
  );
  const stage =
    inv.status === "PAID" ? 4 : inv.status === "SCHEDULED" || inv.status === "APPROVED" ? 3 : inv.status === "PENDING_APPROVAL" ? 2 : 1;
  const approvedRoles = approvals.filter((a) => a.decision === "APPROVED").map((a) => a.role);

  return (
    <>
      <Head title={`${vendor?.name ?? inv.vendor_name_raw} · ${inv.invoice_number}`} sub={`Invoice date ${inv.invoice_date}, due ${inv.due_date}. Received ${inv.received_at.slice(0, 16).replace("T", " ")} via ${inv.source === "UBL" ? "e-invoice" : inv.source === "PDF_AI" ? "PDF read by AI" : "manual entry"}${inv.file_name ? ` (${inv.file_name})` : ""}.`}>
        <Status value={inv.status} />
      </Head>
      <Flash ok={sp.ok} error={sp.error} />

      <div className="steps" style={{ marginBottom: 16 }}>
        {["Received", "Controls", "Approval", "Payment", "Paid"].map((s, i) => (
          <span key={s} className={i < stage || inv.status === "PAID" ? "done" : i === stage ? "now" : undefined}>{s}</span>
        ))}
        {(inv.status === "REJECTED" || inv.status === "DUPLICATE") && <span className="now">Stopped: {inv.status.toLowerCase()}</span>}
      </div>

      <div className="grid g3" style={{ marginBottom: 14 }}>
        <div className="card">
          <div className="muted">Amount</div>
          <div style={{ font: "700 22px var(--f-head)" }}><Eur cents={inv.gross_cents} /></div>
          <div className="muted mono"><Eur cents={inv.net_cents} /> net + <Eur cents={inv.vat_cents} /> VAT</div>
        </div>
        <div className="card">
          <div className="muted">Supplier</div>
          {vendor ? (
            <>
              <div><Link href="/vendors">{vendor.name}</Link> <span className="muted">· {vendor.country}</span></div>
              <div className="muted mono">{vendor.iban ? formatIban(vendor.iban) : "no IBAN"} · {method(vendor.payment_method)}</div>
            </>
          ) : <div className="pill crit">Not in supplier master data</div>}
        </div>
        <div className="card">
          <div className="muted">Purchase order / contract</div>
          <div className="mono">{inv.po_number ?? "none"}</div>
          {inv.extraction_confidence !== null && inv.source === "PDF_AI" && <div className="muted">AI extraction confidence {Math.round(inv.extraction_confidence * 100)}%</div>}
        </div>
      </div>

      <section className="card">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <h2 style={{ margin: 0 }}>Controls</h2>
          {editable && <form action={recheck}><input type="hidden" name="id" value={id} /><button className="btn" type="submit">Run controls again</button></form>}
        </div>
        <div className="checks" style={{ marginTop: 10 }}>
          {checks.map((c) => (
            <div className="check" key={c.id}>
              <Status value={c.status} />
              <strong className="lbl">{c.label}</strong>
              <span>{c.message}</span>
            </div>
          ))}
        </div>
      </section>

      <h2>Coding</h2>
      <form action={saveCoding} className="card">
        <input type="hidden" name="id" value={id} />
        <div className="form" style={{ marginBottom: 12 }}>
          <label>Supplier
            <select id="vendorId" name="vendorId" defaultValue={inv.vendor_id ?? ""} disabled={!editable}>
              <option value="">Unknown supplier</option>
              {(await vendors()).map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
            </select>
          </label>
          <label>Purchase order / contract
            <select id="poId" name="poId" defaultValue={inv.po_id ?? ""} disabled={!editable}>
              <option value="">None</option>
              {pos.map((p) => <option key={p.id} value={p.id}>{p.number} · {p.description}</option>)}
            </select>
          </label>
          <label>Due date<input id="dueDate" name="dueDate" type="date" defaultValue={inv.due_date} disabled={!editable} /></label>
        </div>
        <div className="tbl">
          <table>
            <thead><tr><th>Line</th><th className="num">Net</th><th>VAT code</th><th className="num">VAT</th><th>Ledger account</th><th>Cost center</th></tr></thead>
            <tbody>
              {lines.map((l) => (
                <tr key={l.id}>
                  <td>{l.description}<input type="hidden" name="lineId" value={l.id} /></td>
                  <td className="num"><Eur cents={l.net_cents} /></td>
                  <td>
                    <select id={`vat_${l.id}`} name={`vat_${l.id}`} defaultValue={l.vat_code} disabled={!editable} aria-label="VAT code">
                      {Object.values(VAT_CODES).map((v) => <option key={v.code} value={v.code}>{v.label}</option>)}
                    </select>
                  </td>
                  <td className="num"><Eur cents={l.vat_cents} /></td>
                  <td>
                    <select id={`gl_${l.id}`} name={`gl_${l.id}`} defaultValue={l.gl_account ?? ""} disabled={!editable} aria-label="Ledger account">
                      <option value="">Choose…</option>
                      {gl.map((a) => <option key={a.code} value={a.code}>{a.code} {a.name}</option>)}
                    </select>
                  </td>
                  <td>
                    <select id={`cc_${l.id}`} name={`cc_${l.id}`} defaultValue={l.cost_center ?? ""} disabled={!editable} aria-label="Cost center">
                      <option value="">Choose…</option>
                      {cc.map((c) => <option key={c.code} value={c.code}>{c.code} {c.name}</option>)}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {editable && <div className="row" style={{ marginTop: 12 }}><button className="btn" type="submit">Save coding and check again</button><span className="muted">Saving resets approvals already given.</span></div>}
      </form>

      <div className="grid g2" style={{ marginTop: 14 }}>
        <section className="card">
          <h2 style={{ marginTop: 0 }}>Approval</h2>
          {required.length === 0 && inv.status !== "EXCEPTION" && <p className="muted">No human approval needed: the invoice matched its contract, passed every control and is under the touchless limit.</p>}
          {required.length > 0 && (
            <div className="steps" style={{ marginBottom: 10 }}>
              {required.map((r) => <span key={r} className={approvedRoles.includes(r) ? "done" : undefined}>{roleLabel(r)}</span>)}
            </div>
          )}
          {approvals.map((a) => (
            <p key={a.decided_at}><Status value={a.decision === "APPROVED" ? "PASS" : "FAIL"} /> {a.user_name} ({roleLabel(a.role)}) · {a.decided_at.slice(0, 16).replace("T", " ")}{a.comment ? ` · “${a.comment}”` : ""}</p>
          ))}
          {inv.status === "PENDING_APPROVAL" && (
            canAct.ok ? (
              <form action={approve} className="row">
                <input type="hidden" name="id" value={id} />
                <input id="comment" name="comment" placeholder="Comment (optional)" aria-label="Comment" />
                <button className="btn primary" type="submit">Approve as {me.name}</button>
              </form>
            ) : <p className="muted">{canAct.reason}. Switch role at the bottom left to continue the demo.</p>
          )}
          {editable && (
            <details style={{ marginTop: 12 }}>
              <summary>Reject or mark as duplicate</summary>
              <form action={reject} className="row" style={{ marginTop: 8 }}>
                <input type="hidden" name="id" value={id} />
                <input id="reason" name="reason" placeholder="Reason" aria-label="Reason" required />
                <label className="row" style={{ display: "flex" }}><input type="checkbox" name="duplicate" value="1" /> duplicate</label>
                <button className="btn danger" type="submit">Reject</button>
              </form>
            </details>
          )}
        </section>

        <section className="card">
          <h2 style={{ marginTop: 0 }}>Journal entry</h2>
          {entry.length === 0 ? <p className="muted">Booked automatically when the invoice is approved.</p> : (
            <table>
              <thead><tr><th>Account</th><th className="num">Debit</th><th className="num">Credit</th></tr></thead>
              <tbody>
                {entry.map((l, i) => (
                  <tr key={i}>
                    <td>{l.account} {l.name}{l.vat_box ? <span className="muted"> · box {l.vat_box}</span> : ""}{l.cost_center ? <span className="muted"> · {l.cost_center}</span> : ""}</td>
                    <td className="num">{l.debit_cents ? <Eur cents={l.debit_cents} /> : ""}</td>
                    <td className="num">{l.credit_cents ? <Eur cents={l.credit_cents} /> : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>

      <h2>History</h2>
      <div className="card timeline">
        {trail.map((t) => (
          <div key={t.id}><span className="mono muted">{t.at.slice(0, 16).replace("T", " ")}</span> · {t.action.replace(/_/g, " ").toLowerCase()} {t.actor_name ? <span className="muted">by {t.actor_name}</span> : <span className="muted">by the system</span>}</div>
        ))}
      </div>
    </>
  );
}
