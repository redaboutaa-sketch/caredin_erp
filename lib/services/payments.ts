// Payment runs: proposal, SEPA file, and status SCHEDULED until the bank statement confirms payment.

import { all, get, run, tx, newId, nowIso, setting } from "../db";
import { audit } from "./audit";
import { proposePaymentRun, type PayableInvoice } from "../domain/paymentRun";
import { buildPain001 } from "../domain/sepa";

async function payables(): Promise<PayableInvoice[]> {
  return (await all<any>(
    `SELECT i.id, i.status, i.due_date, i.gross_cents, i.invoice_number, v.name AS vendor_name, v.payment_method, v.iban, v.iban_verified
     FROM ap_invoices i JOIN vendors v ON v.id = i.vendor_id WHERE i.status = 'APPROVED' ORDER BY i.due_date`,
  )).map((r) => ({
    id: r.id, status: r.status, dueDate: r.due_date, grossCents: r.gross_cents, vendorName: r.vendor_name,
    paymentMethod: r.payment_method, iban: r.iban, ibanVerified: r.iban_verified === 1,
    invoiceNumber: r.invoice_number,
  }));
}

export async function paymentProposal(executionDate: string, horizonDays = 7) {
  return proposePaymentRun(await payables(), executionDate, horizonDays);
}

export async function createPaymentRun(invoiceIds: string[], executionDate: string, userId: string): Promise<string> {
  const user = await get<{ role: string }>("SELECT role FROM users WHERE id = ?", userId);
  if (!user || !["FINANCE_MANAGER", "OWNER"].includes(user.role)) throw new Error("Only the finance manager or the owner can create a payment run");
  const proposal = await paymentProposal(executionDate, 3650);
  const chosen = proposal.selected.filter((i) => invoiceIds.includes(i.id));
  if (chosen.length === 0) throw new Error("Select at least one payable invoice");
  const id = newId("pr");
  const count = ((await get<{ n: number }>("SELECT COUNT(*) AS n FROM payment_runs"))?.n ?? 0) + 1;
  const reference = `PR-${executionDate.replace(/-/g, "")}-${String(count).padStart(3, "0")}`;
  const items: { inv: (typeof chosen)[number]; endToEndId: string; invoiceNumber: string; bic: string | null }[] = [];
  for (const [i, inv] of chosen.entries()) {
    const row = (await get<{ invoice_number: string; bic: string | null }>(
      "SELECT i.invoice_number, v.bic FROM ap_invoices i JOIN vendors v ON v.id = i.vendor_id WHERE i.id = ?", inv.id,
    ))!;
    items.push({ inv, endToEndId: `${reference}-${String(i + 1).padStart(3, "0")}`, invoiceNumber: row.invoice_number, bic: row.bic });
  }
  const xml = buildPain001({
    messageId: reference,
    createdAt: nowIso(),
    executionDate,
    debtor: { name: await setting("company_name", "CaredIn B.V."), iban: await setting("company_iban", ""), bic: await setting("company_bic", "") },
    payments: items.map((it) => ({
      endToEndId: it.endToEndId, amountCents: it.inv.grossCents, creditorName: it.inv.vendorName, creditorIban: it.inv.iban!,
      creditorBic: it.bic, remittance: `Factuur ${it.invoiceNumber}`,
    })),
  });
  const total = chosen.reduce((s, i) => s + i.grossCents, 0);
  await tx(async () => {
    await run("INSERT INTO payment_runs (id, reference, execution_date, status, total_cents, item_count, xml, created_by, created_at) VALUES (?, ?, ?, 'EXPORTED', ?, ?, ?, ?, ?)",
      id, reference, executionDate, total, chosen.length, xml, userId, nowIso());
    for (const it of items) {
      await run("INSERT INTO payment_run_items (id, payment_run_id, invoice_id, end_to_end_id, amount_cents) VALUES (?, ?, ?, ?, ?)",
        newId("pri"), id, it.inv.id, it.endToEndId, it.inv.grossCents);
      await run("UPDATE ap_invoices SET status = 'SCHEDULED', payment_run_id = ? WHERE id = ?", id, it.inv.id);
    }
    await audit(userId, "PAYMENT_RUN_CREATED", "payment_run", id, { reference, total, count: chosen.length });
  });
  return id;
}

export async function paymentRuns() {
  return await all<{ id: string; reference: string; execution_date: string; status: string; total_cents: number; item_count: number; created_at: string; creator: string | null; paid: number }>(
    `SELECT r.*, u.name AS creator,
       (SELECT COUNT(*) FROM payment_run_items it JOIN ap_invoices i ON i.id = it.invoice_id WHERE it.payment_run_id = r.id AND i.status = 'PAID') AS paid
     FROM payment_runs r LEFT JOIN users u ON u.id = r.created_by ORDER BY r.created_at DESC`,
  );
}

export async function paymentRunXml(id: string) {
  return await get<{ reference: string; xml: string }>("SELECT reference, xml FROM payment_runs WHERE id = ?", id);
}
