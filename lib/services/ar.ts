// Receivables: CaredIn's own platform-fee invoices (ServiceFactuur), imported
// from the platform, reconciled with the bank and chased with the platform's
// dunning schedule. Plus a read-only monitor of professionals' invoices.

import { all, get, run, tx, newId, nowIso, today } from "../db";
import { audit } from "./audit";
import { requireCan } from "./access";
import { post } from "./ledger";
import { parseCsv, toCsv } from "../domain/csv";
import { toCents, addDays, daysBetween } from "../domain/money";
import { postArInvoice } from "../domain/posting";
import { dunningPhase, nextDunningAction, collectionCostsCents } from "../domain/dunning";

export interface ArRow {
  id: string; invoice_number: string; customer_name: string; customer_kvk: string | null; customer_email: string | null;
  invoice_date: string; due_date: string; hours: number | null; net_cents: number; vat_cents: number; gross_cents: number;
  paid_at: string | null; paid_source: string | null; reminder_at: string | null; notice_at: string | null; final_notice_at: string | null;
}

const d = (s: string | undefined) => (s ? s.slice(0, 10) : null);

/** Imports the ServiceFactuur export of the platform. Existing invoices are updated, never duplicated. */
export async function importServiceInvoices(csv: string, actor: string | null) {
  await requireCan(actor, "ar:import");
  const rows = parseCsv(csv);
  let created = 0;
  let updated = 0;
  await tx(async () => {
    for (const r of rows) {
      const number = r.factuurNummer;
      if (!number) continue;
      const net = toCents(r.bedragExclBtw);
      const vat = r.btwBedrag ? toCents(r.btwBedrag) : Math.round(net * 0.21);
      const gross = r.totaalInclBtw ? toCents(r.totaalInclBtw) : net + vat;
      const date = d(r.factuurDatum)!;
      const existing = await get<ArRow>("SELECT * FROM ar_invoices WHERE invoice_number = ?", number);
      if (existing) {
        // The platform may know a payment the bank feed has not seen yet (or the reverse): keep the first known date.
        await run(`UPDATE ar_invoices SET paid_at = COALESCE(paid_at, ?), paid_source = COALESCE(paid_source, CASE WHEN ? IS NULL THEN NULL ELSE 'PLATFORM' END),
             reminder_at = COALESCE(reminder_at, ?), notice_at = COALESCE(notice_at, ?), final_notice_at = COALESCE(final_notice_at, ?) WHERE id = ?`,
          d(r.betaaldAt), d(r.betaaldAt), d(r.herinneringAt), d(r.aanmaningAt), d(r.veertienDagenBriefAt), existing.id);
        updated++;
        continue;
      }
      const id = newId("ar");
      await run(`INSERT INTO ar_invoices (id, invoice_number, customer_name, customer_kvk, customer_email, invoice_date, due_date, hours, net_cents, vat_cents, gross_cents,
            paid_at, paid_source, reminder_at, notice_at, final_notice_at, imported_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        id, number, r.instelling, r.kvk || null, r.email || null, date, d(r.vervalDatum) ?? addDays(date, 30),
        r.uren ? Number(r.uren.replace(",", ".")) : null, net, vat, gross,
        d(r.betaaldAt), r.betaaldAt ? "PLATFORM" : null, d(r.herinneringAt), d(r.aanmaningAt), d(r.veertienDagenBriefAt), nowIso());
      await post("AR_INVOICE", id, date, `Platform fee invoice ${number}`, postArInvoice({ netCents: net, vatCents: vat, grossCents: gross }));
      await run("UPDATE ar_invoices SET posted = 1 WHERE id = ?", id);
      created++;
    }
    await audit(actor, "SERVICE_INVOICES_IMPORTED", "ar_invoice", null, { created, updated });
  });
  return { created, updated };
}

export async function receivables() {
  const t = today();
  return (await all<ArRow>("SELECT * FROM ar_invoices ORDER BY invoice_date DESC, invoice_number DESC")).map((r) => {
    const state = { dueDate: r.due_date, paidAt: r.paid_at, reminderAt: r.reminder_at, noticeAt: r.notice_at, finalNoticeAt: r.final_notice_at };
    return {
      ...r,
      phase: dunningPhase(state, t),
      nextAction: nextDunningAction(state, t),
      daysLate: r.paid_at ? 0 : Math.max(0, daysBetween(r.due_date, t)),
      collectionCostsCents: collectionCostsCents(r.gross_cents),
    };
  });
}

const ACTION_COLUMN = { REMINDER: "reminder_at", NOTICE: "notice_at", FINAL_NOTICE: "final_notice_at" } as const;

/** Records the dunning letters that are due today (the POC does not send e-mail). */
export async function runDunning(actor: string | null) {
  await requireCan(actor, "ar:dunning");
  const due = (await receivables()).filter((r) => r.nextAction);
  await tx(async () => {
    for (const r of due) {
      await run(`UPDATE ar_invoices SET ${ACTION_COLUMN[r.nextAction!]} = ? WHERE id = ?`, today(), r.id);
      await audit(actor, `DUNNING_${r.nextAction}`, "ar_invoice", r.id, { invoice: r.invoice_number, to: r.customer_email });
    }
  });
  return due.length;
}

/** File for the platform's /admin/debiteuren: payments found on the bank, so nobody ticks them by hand. */
export async function paidStatusExport(): Promise<string> {
  return toCsv(
    (await all<{ invoice_number: string; paid_at: string; paid_source: string }>(
      "SELECT invoice_number, paid_at, paid_source FROM ar_invoices WHERE paid_at IS NOT NULL ORDER BY paid_at",
    )).map((r) => ({ factuurNummer: r.invoice_number, betaaldAt: r.paid_at, bron: r.paid_source })),
  );
}

export async function importZzpInvoices(csv: string, actor: string | null) {
  await requireCan(actor, "ar:import");
  const rows = parseCsv(csv);
  let count = 0;
  await tx(async () => {
    for (const r of rows) {
      if (!r.factuurNummer) continue;
      await run(`INSERT INTO zzp_invoices (id, invoice_number, kind, professional, institution, status, amount_cents, submitted_at, approved_at, accepted_at, sent_at,
            due_date, paid_at, paid_confirmed_by, factored_to, collection_needed, imported_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(invoice_number) DO UPDATE SET status = excluded.status, paid_at = excluded.paid_at, paid_confirmed_by = excluded.paid_confirmed_by,
             collection_needed = excluded.collection_needed, imported_at = excluded.imported_at`,
        newId("zz"), r.factuurNummer, r.soort === "VERZAMEL" ? "VERZAMELFACTUUR" : "DECLARATIE", r.professional, r.instelling, r.status,
        toCents(r.bedrag), d(r.ingediendAt), d(r.goedgekeurdAt), d(r.akkoordAt), d(r.verzondenOp), d(r.vervaldatum), d(r.betaaldAt),
        r.betaaldBevestigdDoor || null, r.overgedragenAan || null, r.incassoNodig === "true" ? 1 : 0, nowIso());
      count++;
    }
    await audit(actor, "ZZP_INVOICES_IMPORTED", "zzp_invoice", null, { count });
  });
  return count;
}

export async function zzpMonitor() {
  const t = today();
  const rows = await all<any>("SELECT * FROM zzp_invoices WHERE bundle_id IS NULL ORDER BY COALESCE(accepted_at, approved_at) DESC NULLS LAST");
  const enriched = rows.map((r) => ({
    ...r,
    overdueDays: !r.paid_at && r.due_date && r.due_date < t ? daysBetween(r.due_date, t) : 0,
    approvalToIssueDays: r.approved_at && r.accepted_at ? daysBetween(r.approved_at, r.accepted_at) : null,
  }));
  const byInstitution = new Map<string, { institution: string; open: number; overdue: number; overdueCents: number; paid: number; avgDaysToPay: number[] }>();
  for (const r of enriched) {
    const s = byInstitution.get(r.institution) ?? { institution: r.institution, open: 0, overdue: 0, overdueCents: 0, paid: 0, avgDaysToPay: [] as number[] };
    if (r.paid_at) {
      s.paid++;
      if (r.accepted_at) s.avgDaysToPay.push(daysBetween(r.accepted_at, r.paid_at));
    } else if (r.accepted_at) s.open++;
    if (r.overdueDays > 0) { s.overdue++; s.overdueCents += r.amount_cents; }
    byInstitution.set(r.institution, s);
  }
  return {
    invoices: enriched,
    institutions: [...byInstitution.values()]
      .map((s) => ({ ...s, avgDaysToPay: s.avgDaysToPay.length ? Math.round(s.avgDaysToPay.reduce((a, b) => a + b, 0) / s.avgDaysToPay.length) : null }))
      .sort((a, b) => b.overdueCents - a.overdueCents),
    waitingForAkkoord: enriched.filter((r) => r.approved_at && !r.accepted_at).length,
  };
}
