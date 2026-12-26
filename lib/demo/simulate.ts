// Demo only: builds the bank statement the bank would send after the latest
// payment runs and card/direct-debit charges, then imports it like a real file.

import { all, get, today, setting } from "../db";
import { addDays } from "../domain/money";
import { buildCamt053, type CamtEntryInput } from "./builders";
import { importCamt } from "../services/bank";

export async function simulateBankStatement(actor: string | null) {
  const T = today();
  const entries: CamtEntryInput[] = [];
  for (const it of await all<{ end_to_end_id: string; amount_cents: number; name: string; iban: string; invoice_number: string }>(
    `SELECT it.end_to_end_id, it.amount_cents, v.name, v.iban, i.invoice_number FROM payment_run_items it
     JOIN ap_invoices i ON i.id = it.invoice_id JOIN vendors v ON v.id = i.vendor_id WHERE i.status = 'SCHEDULED'`,
  )) {
    entries.push({ date: T, amountCents: -it.amount_cents, name: it.name.toUpperCase(), iban: it.iban, remittance: `Factuur ${it.invoice_number}`, endToEndId: it.end_to_end_id });
  }
  for (const i of await all<{ gross_cents: number; invoice_number: string; name: string; payment_method: string; match_keywords: string }>(
    `SELECT i.gross_cents, i.invoice_number, v.name, v.payment_method, v.match_keywords FROM ap_invoices i JOIN vendors v ON v.id = i.vendor_id
     WHERE i.status = 'APPROVED' AND v.payment_method IN ('CARD','DIRECT_DEBIT')`,
  )) {
    const label = (i.match_keywords.split(",")[0] ?? i.name).toUpperCase();
    entries.push({
      date: T, amountCents: -i.gross_cents, name: label,
      remittance: i.payment_method === "DIRECT_DEBIT" ? `Incasso ${i.name} ${i.invoice_number}` : `Kaartbetaling ${label}`,
    });
  }
  // Two institutions pay their platform-fee invoice: one with the reference, one without.
  const open = await all<{ invoice_number: string; gross_cents: number; customer_name: string }>(
    "SELECT invoice_number, gross_cents, customer_name FROM ar_invoices WHERE paid_at IS NULL AND due_date >= ? ORDER BY invoice_date LIMIT 2", T,
  );
  if (open[0]) entries.push({ date: T, amountCents: open[0].gross_cents, name: open[0].customer_name.toUpperCase(), remittance: `${open[0].invoice_number}` });
  if (open[1]) entries.push({ date: T, amountCents: open[1].gross_cents, name: open[1].customer_name.toUpperCase(), remittance: "Betaling factuur CaredIn" });
  if (entries.length === 0) throw new Error("Nothing to put on a statement: create a payment run first");

  const last = await get<{ closing_cents: number }>("SELECT closing_cents FROM bank_statements ORDER BY to_date DESC, imported_at DESC LIMIT 1");
  const id = `ING-DEMO-${Date.now()}`;
  const xml = buildCamt053({ id, iban: await setting("company_iban", ""), from: addDays(T, -2), to: T, openingCents: last?.closing_cents ?? 0, entries });
  return await importCamt(xml, `${id}.xml`, actor);
}
