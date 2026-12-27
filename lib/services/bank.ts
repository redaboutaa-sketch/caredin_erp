// Bank statement import (CAMT.053) and automatic reconciliation.

import { all, get, run, tx, newId, nowIso } from "../db";
import { audit } from "./audit";
import { requireCan } from "./access";
import { post } from "./ledger";
import { queueWriteback } from "./writeback";
import { parseCamt053 } from "../domain/camt";
import { proposeMatch, AUTO_THRESHOLD, type ReconcileContext } from "../domain/reconcile";
import { postApPayment, postArReceipt, postBankFee } from "../domain/posting";

export interface BankTxRow {
  id: string; statement_id: string; booking_date: string; amount_cents: number; counterparty_name: string | null;
  counterparty_iban: string | null; remittance: string | null; end_to_end_id: string | null; match_type: string;
  match_id: string | null; match_confidence: number | null; match_reason: string | null; status: string; match_label?: string | null;
}

export async function importCamt(xml: string, fileName: string, actor: string | null) {
  await requireCan(actor, "bank:reconcile");
  const statements = parseCamt053(xml);
  let imported = 0;
  let skipped = 0;
  await tx(async () => {
    for (const st of statements) {
      if (await get("SELECT id FROM bank_statements WHERE statement_id = ?", st.statementId)) {
        skipped++;
        continue;
      }
      const sid = newId("bs");
      await run(`INSERT INTO bank_statements (id, statement_id, iban, from_date, to_date, opening_cents, closing_cents, file_name, imported_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, sid, st.statementId, st.iban, st.fromDate, st.toDate, st.openingCents, st.closingCents, fileName, nowIso());
      for (const e of st.entries) {
        await run(`INSERT INTO bank_transactions (id, statement_id, booking_date, amount_cents, counterparty_name, counterparty_iban, remittance, end_to_end_id)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, newId("bt"), sid, e.bookingDate, e.amountCents, e.counterpartyName, e.counterpartyIban, e.remittance, e.endToEndId);
        imported++;
      }
    }
    await audit(actor, "BANK_STATEMENT_IMPORTED", "bank_statement", null, { fileName, transactions: imported, skippedStatements: skipped });
  });
  const result = await autoReconcile(actor);
  return { imported, skipped, ...result };
}

async function context(): Promise<ReconcileContext> {
  return {
    paymentItems: (await all<any>(
      "SELECT it.end_to_end_id, it.invoice_id, it.amount_cents FROM payment_run_items it JOIN ap_invoices i ON i.id = it.invoice_id WHERE i.status = 'SCHEDULED'",
    )).map((r) => ({ endToEndId: r.end_to_end_id, invoiceId: r.invoice_id, amountCents: r.amount_cents })),
    apOpen: (await all<any>(
      `SELECT i.id, i.invoice_number, i.invoice_date, i.gross_cents, v.name, v.iban, v.match_keywords FROM ap_invoices i JOIN vendors v ON v.id = i.vendor_id
       WHERE i.status IN ('APPROVED','SCHEDULED')`,
    )).map((r) => ({
      id: r.id, invoiceNumber: r.invoice_number, grossCents: r.gross_cents, invoiceDate: r.invoice_date, vendorName: r.name, vendorIban: r.iban,
      vendorKeywords: (r.match_keywords ?? "").split(",").map((k: string) => k.trim().toLowerCase()).filter(Boolean),
    })),
    arOpen: (await all<any>("SELECT id, invoice_number, gross_cents, customer_name FROM ar_invoices WHERE paid_at IS NULL")).map((r) => ({
      id: r.id, invoiceNumber: r.invoice_number, grossCents: r.gross_cents, customerName: r.customer_name,
    })),
    feeKeywords: ["kosten betalingsverkeer", "bankkosten", "service fee", "transactiekosten"],
  };
}

/** Matches every open transaction; books those above the confidence threshold, suggests the rest. */
export async function autoReconcile(actor: string | null) {
  const open = await all<BankTxRow>("SELECT * FROM bank_transactions WHERE status IN ('UNMATCHED','SUGGESTED') ORDER BY booking_date");
  let matched = 0;
  let suggested = 0;
  for (const t of open) {
    const p = proposeMatch(
      { bookingDate: t.booking_date, amountCents: t.amount_cents, counterpartyName: t.counterparty_name, counterpartyIban: t.counterparty_iban, remittance: t.remittance, endToEndId: t.end_to_end_id },
      await context(),
    );
    if (p.type === "NONE") {
      await run("UPDATE bank_transactions SET status = 'UNMATCHED', match_type = 'NONE', match_id = NULL, match_confidence = NULL, match_reason = ? WHERE id = ?", p.reason, t.id);
      continue;
    }
    await run("UPDATE bank_transactions SET match_type = ?, match_id = ?, match_confidence = ?, match_reason = ?, status = 'SUGGESTED' WHERE id = ?",
      p.type, p.id ?? null, p.confidence, p.reason, t.id);
    if (p.confidence >= AUTO_THRESHOLD) {
      await applyMatch(t.id, actor, true);
      matched++;
    } else suggested++;
  }
  return { matched, suggested, unmatched: open.length - matched - suggested };
}

export async function applyMatch(txId: string, actor: string | null, automatic = false): Promise<void> {
  if (!automatic) await requireCan(actor, "bank:reconcile");
  const t = await get<BankTxRow>("SELECT * FROM bank_transactions WHERE id = ?", txId);
  if (!t || t.status === "MATCHED" || t.match_type === "NONE") throw new Error("Nothing to confirm");
  const amount = Math.abs(t.amount_cents);
  await tx(async () => {
    if (t.match_type === "AP_INVOICE") {
      const inv = (await get<{ id: string; invoice_number: string; payment_run_id: string | null }>("SELECT * FROM ap_invoices WHERE id = ?", t.match_id!))!;
      await run("UPDATE ap_invoices SET status = 'PAID', paid_at = ? WHERE id = ?", t.booking_date, inv.id);
      await post("AP_PAYMENT", t.id, t.booking_date, `Payment of supplier invoice ${inv.invoice_number}`, postApPayment(amount));
      if (inv.payment_run_id) {
        const left = (await get<{ n: number }>(
          "SELECT COUNT(*) AS n FROM payment_run_items it JOIN ap_invoices i ON i.id = it.invoice_id WHERE it.payment_run_id = ? AND i.status <> 'PAID'",
          inv.payment_run_id,
        ))!.n;
        if (left === 0) await run("UPDATE payment_runs SET status = 'RECONCILED' WHERE id = ?", inv.payment_run_id);
      }
    } else if (t.match_type === "AR_INVOICE") {
      const inv = (await get<{ id: string; invoice_number: string; gross_cents: number }>("SELECT * FROM ar_invoices WHERE id = ?", t.match_id!))!;
      if (amount >= inv.gross_cents) await run("UPDATE ar_invoices SET paid_at = ?, paid_source = 'BANK' WHERE id = ?", t.booking_date, inv.id);
      await post("AR_RECEIPT", t.id, t.booking_date, `Payment received for ${inv.invoice_number}`, postArReceipt(amount));
      await run("UPDATE bank_transactions SET status = 'MATCHED' WHERE id = ?", txId);
      await queueWriteback(t.id, actor, automatic);
    } else if (t.match_type === "BANK_FEE") {
      await post("BANK_FEE", t.id, t.booking_date, "Bank charges", postBankFee(amount));
    }
    await run("UPDATE bank_transactions SET status = 'MATCHED' WHERE id = ?", txId);
    await audit(actor, automatic ? "AUTO_RECONCILED" : "RECONCILED", "bank_transaction", txId, { type: t.match_type, target: t.match_id, confidence: t.match_confidence });
  });
}

export async function manualMatch(txId: string, type: "AP_INVOICE" | "AR_INVOICE" | "BANK_FEE", targetId: string | null, actor: string): Promise<void> {
  await requireCan(actor, "bank:reconcile");
  await run("UPDATE bank_transactions SET match_type = ?, match_id = ?, match_confidence = 1, match_reason = 'Matched by hand', status = 'SUGGESTED' WHERE id = ?",
    type, targetId, txId);
  await applyMatch(txId, actor);
}

export async function ignoreTransaction(txId: string, actor: string): Promise<void> {
  await requireCan(actor, "bank:reconcile");
  await run("UPDATE bank_transactions SET status = 'IGNORED' WHERE id = ?", txId);
  await audit(actor, "TRANSACTION_IGNORED", "bank_transaction", txId);
}

export async function transactions() {
  return await all<BankTxRow>(
    `SELECT t.*, COALESCE(
        (SELECT v.name || ' · ' || i.invoice_number FROM ap_invoices i JOIN vendors v ON v.id = i.vendor_id WHERE t.match_type = 'AP_INVOICE' AND i.id = t.match_id),
        (SELECT a.customer_name || ' · ' || a.invoice_number FROM ar_invoices a WHERE t.match_type = 'AR_INVOICE' AND a.id = t.match_id)
      ) AS match_label
     FROM bank_transactions t ORDER BY t.booking_date DESC, t.amount_cents`,
  );
}

export async function openItemsForManualMatch() {
  return {
    ap: await all<{ id: string; label: string; gross_cents: number }>(
      "SELECT i.id, v.name || ' · ' || i.invoice_number AS label, i.gross_cents FROM ap_invoices i JOIN vendors v ON v.id = i.vendor_id WHERE i.status IN ('APPROVED','SCHEDULED') ORDER BY v.name",
    ),
    ar: await all<{ id: string; label: string; gross_cents: number }>(
      "SELECT id, customer_name || ' · ' || invoice_number AS label, gross_cents FROM ar_invoices WHERE paid_at IS NULL ORDER BY invoice_number",
    ),
  };
}
