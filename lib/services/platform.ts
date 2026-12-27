// Automatic collection of invoices from the CaredIn platform.
//
// The platform is the source of truth: invoices are read, never created,
// numbered or changed here. What is kept is what finance needs to reconcile
// the bank and follow late payers; everything else stays on the platform.

import { all, get, run, tx, newId, nowIso } from "../db";
import { audit } from "./audit";
import { requireCan } from "./access";
import { post } from "./ledger";
import { postArInvoice } from "../domain/posting";
import { platformConfig } from "../integrations/caredin/config";
import { listChanged, ServiceInvoice, ProfessionalInvoice, Employer, PlatformError } from "../integrations/caredin/client";

const OVERLAP_MS = 5 * 60_000;
const LEASE_MS = 10 * 60_000;

const day = (s: string | null | undefined) => (s ? s.slice(0, 10) : null);

/** "304.50" to 30450, without going through a float. */
export function decimalToCents(s: string): number {
  const m = /^(-?)(\d+)\.(\d{2})$/.exec(s);
  if (!m) throw new Error(`Not an amount: ${s}`);
  return (m[1] ? -1 : 1) * (Number(m[2]) * 100 + Number(m[3]));
}

/** Test accounts never leave the platform; should one slip through, it stops here. */
const isTestAccount = (e: Employer | undefined) => !e || (e.kvk ?? "").toLowerCase().startsWith("test_");

export interface SyncCounts { created: number; updated: number; skipped: number; flagged: number }
const zero = (): SyncCounts => ({ created: 0, updated: 0, skipped: 0, flagged: 0 });

async function takeLease(): Promise<boolean> {
  const now = new Date();
  await run("INSERT INTO integration_sync (resource) VALUES ('job') ON CONFLICT (resource) DO NOTHING");
  const got = await all("UPDATE integration_sync SET lease_until = ? WHERE resource = 'job' AND (lease_until IS NULL OR lease_until < ?) RETURNING resource",
    new Date(now.getTime() + LEASE_MS).toISOString(), now.toISOString());
  return got.length === 1;
}

async function since(resource: string): Promise<string | null> {
  const mark = (await get<{ updated_since: string | null }>("SELECT updated_since FROM integration_sync WHERE resource = ?", resource))?.updated_since;
  // Ask again with an overlap: receiving an invoice twice is harmless, missing one is not.
  return mark ? new Date(new Date(mark).getTime() - OVERLAP_MS).toISOString() : null;
}

async function record(resource: string, outcome: { mark?: string | null; counts?: SyncCounts; error?: string }): Promise<void> {
  const now = nowIso();
  await run("INSERT INTO integration_sync (resource) VALUES (?) ON CONFLICT (resource) DO NOTHING", resource);
  if (outcome.error) await run("UPDATE integration_sync SET last_run_at = ?, last_error = ? WHERE resource = ?", now, outcome.error, resource);
  else await run("UPDATE integration_sync SET last_run_at = ?, last_success_at = ?, last_error = NULL, last_counts = ?, updated_since = COALESCE(?, updated_since) WHERE resource = ?",
    now, now, JSON.stringify(outcome.counts), outcome.mark ?? null, resource);
}

const newest = (rows: { updated_at: string }[]) => rows.reduce<string | null>((m, r) => (!m || r.updated_at > m ? r.updated_at : m), null);

async function storeServiceInvoices(rows: ServiceInvoice[], employers: Map<string, Employer>): Promise<SyncCounts> {
  const c = zero();
  for (const r of rows) {
    const employer = employers.get(r.employer_id);
    if (isTestAccount(employer)) { c.skipped++; continue; }
    const net = decimalToCents(r.amount_excl_vat), vat = decimalToCents(r.vat_amount), gross = decimalToCents(r.amount_incl_vat);
    const paid = day(r.paid_at);
    // An invoice that came in earlier through the CSV import is the same invoice: link it, do not duplicate it.
    const existing = await get<{ id: string; net_cents: number; vat_cents: number; gross_cents: number }>(
      "SELECT id, net_cents, vat_cents, gross_cents FROM ar_invoices WHERE platform_id = ? OR (platform_id IS NULL AND invoice_number = ?)", r.id, r.number);
    if (existing) {
      await run(`UPDATE ar_invoices SET platform_id = ?, platform_updated_at = ?, platform_paid_at = ?, platform_paid_by = ?,
           paid_at = COALESCE(paid_at, ?), paid_source = COALESCE(paid_source, CASE WHEN ?::text IS NULL THEN NULL ELSE 'PLATFORM' END),
           reminder_at = COALESCE(reminder_at, ?), notice_at = COALESCE(notice_at, ?), final_notice_at = COALESCE(final_notice_at, ?) WHERE id = ?`,
        r.id, r.updated_at, paid, r.paid_registered_by ?? null, paid, paid,
        day(r.dunning?.reminder_at), day(r.dunning?.notice_at), day(r.dunning?.final_notice_at), existing.id);
      if (existing.net_cents !== net || existing.vat_cents !== vat || existing.gross_cents !== gross) {
        // An issued invoice should not change. The booked amounts stay; a person looks at it.
        await audit(null, "PLATFORM_INVOICE_AMOUNT_DIFFERS", "ar_invoice", existing.id, { invoice: r.number, booked: existing.gross_cents, platform: gross });
        c.flagged++;
      }
      c.updated++;
      continue;
    }
    const id = newId("ar");
    const date = day(r.issue_date)!;
    await run(`INSERT INTO ar_invoices (id, invoice_number, customer_name, customer_kvk, customer_email, invoice_date, due_date, hours, net_cents, vat_cents, gross_cents,
          paid_at, paid_source, reminder_at, notice_at, final_notice_at, imported_at, platform_id, platform_updated_at, platform_paid_at, platform_paid_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id, r.number, employer!.company_name, employer!.kvk ?? null, employer!.billing_email ?? null, date, day(r.due_date)!, r.hours == null ? null : Number(r.hours),
      net, vat, gross, paid, paid ? "PLATFORM" : null, day(r.dunning?.reminder_at), day(r.dunning?.notice_at), day(r.dunning?.final_notice_at), nowIso(),
      r.id, r.updated_at, paid, r.paid_registered_by ?? null);
    await post("AR_INVOICE", id, date, `Platform fee invoice ${r.number}`, postArInvoice({ netCents: net, vatCents: vat, grossCents: gross }));
    await run("UPDATE ar_invoices SET posted = 1 WHERE id = ?", id);
    c.created++;
  }
  return c;
}

async function storeProfessionalInvoices(rows: ProfessionalInvoice[], employers: Map<string, Employer>): Promise<SyncCounts> {
  const c = zero();
  for (const r of rows) {
    const employer = employers.get(r.employer_id);
    if (isTestAccount(employer)) { c.skipped++; continue; }
    const values = [r.number, r.kind, r.professional.trade_name || r.professional.display_name, employer!.company_name, r.status, decimalToCents(r.amount),
      day(r.submitted_at), day(r.approved_at), day(r.issued_at), day(r.sent_at), day(r.due_date), day(r.paid_at), r.paid_confirmed_by ?? null,
      r.factored_to ?? null, r.collection_needed ? 1 : 0, nowIso(), r.id, r.bundle_id ?? null];
    const existing = await get<{ id: string }>(
      "SELECT id FROM zzp_invoices WHERE platform_id = ? OR (platform_id IS NULL AND invoice_number IS NOT NULL AND invoice_number = ?)", r.id, r.number);
    if (existing) {
      // A view of the platform: every field follows it.
      await run(`UPDATE zzp_invoices SET invoice_number = ?, kind = ?, professional = ?, institution = ?, status = ?, amount_cents = ?, submitted_at = ?, approved_at = ?,
           accepted_at = ?, sent_at = ?, due_date = ?, paid_at = ?, paid_confirmed_by = ?, factored_to = ?, collection_needed = ?, imported_at = ?, platform_id = ?, bundle_id = ?
           WHERE id = ?`, ...values, existing.id);
      c.updated++;
    } else {
      await run(`INSERT INTO zzp_invoices (invoice_number, kind, professional, institution, status, amount_cents, submitted_at, approved_at, accepted_at, sent_at, due_date,
           paid_at, paid_confirmed_by, factored_to, collection_needed, imported_at, platform_id, bundle_id, id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ...values, newId("zz"));
      c.created++;
    }
  }
  return c;
}

export interface SyncResult { ran: boolean; service?: SyncCounts; professional?: SyncCounts; error?: string }

/**
 * Collects what changed on the platform since the last successful run.
 * actor is the person who pressed the button, or null for the scheduled run.
 */
export async function syncPlatform(actor: string | null): Promise<SyncResult> {
  await requireCan(actor, "ar:import");
  if (!platformConfig()) throw new Error("The connection to the platform is not configured");
  if (!(await takeLease())) return { ran: false };
  const result: SyncResult = { ran: true };
  try {
    // Institutions are read in full every time and kept in memory only: the invoices carry the name they need.
    const employers = new Map((await listChanged("employers", Employer, null)).map((e) => [e.id, e]));
    const steps = [
      { resource: "service-invoices", key: "service" as const, schema: ServiceInvoice, store: storeServiceInvoices },
      { resource: "professional-invoices", key: "professional" as const, schema: ProfessionalInvoice, store: storeProfessionalInvoices },
    ] as const;
    for (const step of steps) {
      try {
        const rows = await listChanged(step.resource, step.schema as any, await since(step.resource)) as any[];
        // All or nothing per resource: the mark only moves when every invoice of the batch is stored.
        const counts = await tx(async () => {
          const c = await (step.store as any)(rows, employers) as SyncCounts;
          await record(step.resource, { mark: newest(rows), counts: c });
          return c;
        });
        result[step.key] = counts;
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        await record(step.resource, { error: message });
        result.error = message;
      }
    }
  } catch (e) {
    result.error = e instanceof PlatformError ? e.message : e instanceof Error ? e.message : String(e);
    await record("service-invoices", { error: result.error });
    await record("professional-invoices", { error: result.error });
  } finally {
    await run("UPDATE integration_sync SET lease_until = NULL WHERE resource = 'job'");
  }
  const changed = (c?: SyncCounts) => (c ? c.created + c.updated + c.skipped : 0);
  if (actor || result.error || changed(result.service) + changed(result.professional) > 0) {
    await audit(actor, result.error ? "PLATFORM_SYNC_FAILED" : "PLATFORM_SYNC", "integration", null, result);
  }
  return result;
}

export interface SyncStatus {
  configured: boolean; address: string | null; everyMinutes: number | null;
  resources: { resource: string; last_run_at: string | null; last_success_at: string | null; last_error: string | null; last_counts: SyncCounts | null }[];
  late: boolean;
}

export async function syncStatus(): Promise<SyncStatus> {
  const cfg = platformConfig();
  const rows = await all<any>("SELECT * FROM integration_sync WHERE resource <> 'job' ORDER BY resource DESC");
  const resources = rows.map((r) => ({ ...r, last_counts: r.last_counts ? JSON.parse(r.last_counts) : null }));
  const hourAgo = new Date(Date.now() - 60 * 60_000).toISOString();
  return {
    configured: Boolean(cfg),
    address: cfg ? new URL(cfg.url).host : null,
    everyMinutes: cfg?.syncMinutes ?? null,
    resources,
    // No successful collection for an hour: finance should know.
    late: Boolean(cfg) && (resources.length < 2 || resources.some((r) => !r.last_success_at || r.last_success_at < hourAgo)),
  };
}
