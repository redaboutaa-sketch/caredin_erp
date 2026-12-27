// Payment write-back: tells the platform that one of CaredIn's own invoices
// was paid, once the payment is found on the bank statement and the match is
// validated. This replaces ticking "paid" by hand on the platform.
//
// Limits that must hold:
// - only CaredIn's own invoices (ServiceFactuur). Money between an institution
//   and a professional never passes through CaredIn and is never reported here;
// - nothing leaves without a booked bank line for exactly the invoice amount;
// - a line is reported once: the bank reference is the idempotency key.

import { all, get, run, newId, nowIso } from "../db";
import { audit } from "./audit";
import { requireCan } from "./access";
import { fromCents } from "../domain/money";
import { platformConfig } from "../integrations/caredin/config";
import { PlatformError, reportServiceInvoicePayment } from "../integrations/caredin/client";

export type WritebackStatus = "AWAITING_RELEASE" | "PENDING" | "SENT" | "REFUSED" | "NOT_SENT" | "STOPPED";

export interface WritebackRow {
  id: string; ar_invoice_id: string; bank_transaction_id: string; invoice_number: string; paid_at: string; amount_cents: number;
  bank_reference: string; counterparty_name: string | null; status: WritebackStatus; attempts: number; next_attempt_at: string | null;
  last_code: string | null; last_error: string | null; released_by: string | null; created_at: string; sent_at: string | null;
}

// Minutes to wait after each failed attempt; after the last one a person decides.
const RETRY_MINUTES = [1, 5, 30, 120, 360, 1440, 1440, 1440, 1440];
export const MAX_ATTEMPTS = RETRY_MINUTES.length + 1;

/**
 * Called when a bank line is booked against one of CaredIn's invoices.
 * Runs inside the booking's transaction: the payment and its report exist together or not at all.
 */
export async function queueWriteback(bankTransactionId: string, actor: string | null, automatic: boolean): Promise<void> {
  const row = await get<any>(
    `SELECT t.id, t.amount_cents, t.booking_date, t.counterparty_name, t.end_to_end_id, s.statement_id AS statement, a.id AS invoice_id, a.invoice_number,
            a.gross_cents, a.platform_id
     FROM bank_transactions t JOIN bank_statements s ON s.id = t.statement_id JOIN ar_invoices a ON a.id = t.match_id
     WHERE t.id = ? AND t.match_type = 'AR_INVOICE'`, bankTransactionId);
  // Invoices from the CSV import are not known to the API: nothing to report.
  if (!row || !row.platform_id) return;
  const exact = row.amount_cents === row.gross_cents;
  const status: WritebackStatus = !exact ? "NOT_SENT" : automatic && !platformConfig()?.autoWriteback ? "AWAITING_RELEASE" : "PENDING";
  const id = newId("wb");
  await run(`INSERT INTO payment_writebacks (id, ar_invoice_id, bank_transaction_id, invoice_number, paid_at, amount_cents, bank_reference, counterparty_name, status,
        next_attempt_at, last_code, last_error, released_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id, row.invoice_id, row.id, row.invoice_number, row.booking_date, row.amount_cents, `${row.statement}/${row.id}`, row.counterparty_name, status,
    status === "PENDING" ? nowIso() : null, exact ? null : "AMOUNT_DIFFERS",
    exact ? null : `Received ${fromCents(row.amount_cents)}, invoice is ${fromCents(row.gross_cents)}: the platform takes full payments only`,
    status === "PENDING" ? actor : null, nowIso());
  await audit(actor, "PAYMENT_REPORT_QUEUED", "payment_writeback", id, { invoice: row.invoice_number, status });
}

/** A person confirms that a payment matched by the machine may be reported. */
export async function releaseWriteback(id: string, actor: string): Promise<void> {
  await requireCan(actor, "bank:reconcile");
  const done = await all("UPDATE payment_writebacks SET status = 'PENDING', next_attempt_at = ?, released_by = ? WHERE id = ? AND status = 'AWAITING_RELEASE' RETURNING id", nowIso(), actor, id);
  if (!done.length) throw new Error("This payment is not waiting for a release");
  await audit(actor, "PAYMENT_REPORT_RELEASED", "payment_writeback", id);
}

/** Puts a report that stopped after too many failures back in the queue. */
export async function retryWriteback(id: string, actor: string): Promise<void> {
  await requireCan(actor, "bank:reconcile");
  const done = await all("UPDATE payment_writebacks SET status = 'PENDING', attempts = 0, next_attempt_at = ? WHERE id = ? AND status = 'STOPPED' RETURNING id", nowIso(), id);
  if (!done.length) throw new Error("Only a stopped report can be tried again");
  await audit(actor, "PAYMENT_REPORT_RETRIED", "payment_writeback", id);
}

/** Still true at the moment of sending? The bank line must be booked against this invoice, for exactly its amount. */
async function stillValid(w: WritebackRow): Promise<string | null> {
  const t = await get<any>(
    `SELECT t.status, t.match_type, t.match_id, t.amount_cents, a.gross_cents, a.platform_id, a.invoice_number
     FROM bank_transactions t LEFT JOIN ar_invoices a ON a.id = t.match_id AND t.match_type = 'AR_INVOICE' WHERE t.id = ?`, w.bank_transaction_id);
  if (!t || t.status !== "MATCHED" || t.match_type !== "AR_INVOICE" || t.match_id !== w.ar_invoice_id) return "The bank line is no longer booked against this invoice";
  if (!t.platform_id || t.invoice_number !== w.invoice_number) return "The invoice is not a platform invoice";
  if (t.amount_cents !== t.gross_cents || t.amount_cents !== w.amount_cents) return "The amount received is not the invoice amount";
  return null;
}

export interface SendResult { sent: number; refused: number; failed: number; held: number }

/** Sends the reports that are due. Safe to call at any time and from several servers: a repeated report changes nothing on the platform. */
export async function sendWritebacks(): Promise<SendResult> {
  const out: SendResult = { sent: 0, refused: 0, failed: 0, held: 0 };
  if (!platformConfig()) return out;
  const due = await all<WritebackRow>("SELECT * FROM payment_writebacks WHERE status = 'PENDING' AND next_attempt_at <= ? ORDER BY created_at LIMIT 50", nowIso());
  for (const w of due) {
    const problem = await stillValid(w);
    if (problem) {
      await run("UPDATE payment_writebacks SET status = 'NOT_SENT', last_code = 'NOT_VALID', last_error = ?, next_attempt_at = NULL WHERE id = ?", problem, w.id);
      await audit(null, "PAYMENT_REPORT_HELD", "payment_writeback", w.id, { invoice: w.invoice_number, reason: problem });
      out.held++;
      continue;
    }
    try {
      const answer = await reportServiceInvoicePayment(w.invoice_number, {
        paid_at: w.paid_at, amount: fromCents(w.amount_cents), bank_reference: w.bank_reference, counterparty_name: w.counterparty_name, source: "BANK",
      });
      await run("UPDATE payment_writebacks SET status = 'SENT', attempts = attempts + 1, sent_at = ?, next_attempt_at = NULL, last_code = NULL, last_error = NULL WHERE id = ?", nowIso(), w.id);
      await run("UPDATE ar_invoices SET platform_paid_at = ?, platform_paid_by = ? WHERE id = ?", (answer.paid_at ?? w.paid_at).slice(0, 10), answer.paid_registered_by ?? "ERP", w.ar_invoice_id);
      await audit(null, "PAYMENT_REPORTED", "payment_writeback", w.id, { invoice: w.invoice_number, bank_reference: w.bank_reference, amount_cents: w.amount_cents });
      out.sent++;
    } catch (e) {
      const err = e instanceof PlatformError ? e : new PlatformError(e instanceof Error ? e.message : String(e), 0, "ERROR");
      const attempts = w.attempts + 1;
      if (!err.retryable) {
        // The platform said no (already paid with another reference, amount differs, unknown invoice): a person looks at it.
        await run("UPDATE payment_writebacks SET status = 'REFUSED', attempts = ?, next_attempt_at = NULL, last_code = ?, last_error = ? WHERE id = ?", attempts, err.code, err.message, w.id);
        await audit(null, "PAYMENT_REPORT_REFUSED", "payment_writeback", w.id, { invoice: w.invoice_number, code: err.code });
        out.refused++;
      } else if (attempts >= MAX_ATTEMPTS) {
        await run("UPDATE payment_writebacks SET status = 'STOPPED', attempts = ?, next_attempt_at = NULL, last_code = ?, last_error = ? WHERE id = ?", attempts, err.code, err.message, w.id);
        await audit(null, "PAYMENT_REPORT_STOPPED", "payment_writeback", w.id, { invoice: w.invoice_number, code: err.code, attempts });
        out.failed++;
      } else {
        const wait = Math.max(RETRY_MINUTES[attempts - 1] * 60, err.retryAfterSeconds ?? 0);
        await run("UPDATE payment_writebacks SET attempts = ?, next_attempt_at = ?, last_code = ?, last_error = ? WHERE id = ?",
          attempts, new Date(Date.now() + wait * 1000).toISOString(), err.code, err.message, w.id);
        out.failed++;
      }
    }
  }
  return out;
}

export async function writebacks(): Promise<(WritebackRow & { customer_name: string })[]> {
  return all(`SELECT w.*, a.customer_name FROM payment_writebacks w JOIN ar_invoices a ON a.id = w.ar_invoice_id
              ORDER BY CASE w.status WHEN 'SENT' THEN 1 ELSE 0 END, w.created_at DESC LIMIT 200`);
}
