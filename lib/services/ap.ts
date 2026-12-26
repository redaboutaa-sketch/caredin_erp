// Accounts payable: intake, coding, controls, approval and posting of supplier invoices.

import { all, get, run, tx, newId, nowIso, today } from "../db";
import { audit } from "./audit";
import { requireCan } from "./access";
import { post } from "./ledger";
import { addDays } from "../domain/money";
import { normalizeIban } from "../domain/iban";
import { findDuplicate } from "../domain/duplicates";
import { matchInvoiceToPo, selectPo, type PoForMatch } from "../domain/matching";
import { runChecks, type Check } from "../domain/checks";
import { requiredApprovals, canApprove, nextPendingRole, type Role } from "../domain/approval";
import { vatCodeFromUbl, VAT_CODES, type VatCode } from "../domain/vat";
import { postApInvoice } from "../domain/posting";
import type { ParsedInvoice } from "../domain/ubl";

export interface VendorRow {
  id: string; name: string; country: string; kvk: string | null; vat_number: string | null; iban: string | null; bic: string | null;
  iban_changed_at: string | null; iban_verified: number; email: string | null; default_gl: string | null; default_cost_center: string | null;
  payment_method: string; payment_terms_days: number; po_required: number; match_keywords: string | null; active: number;
  created_at: string;
}

export interface ApInvoiceRow {
  id: string; vendor_id: string | null; vendor_name_raw: string | null; invoice_number: string; invoice_date: string; due_date: string;
  currency: string; net_cents: number; vat_cents: number; gross_cents: number; po_id: string | null; status: string; source: string;
  file_name: string | null; extraction_confidence: number | null; checks_json: string | null; required_approvals_json: string | null;
  entered_by: string | null; received_at: string; approved_at: string | null; paid_at: string | null; payment_run_id: string | null;
  vendor_name?: string | null; po_number?: string | null;
}

export interface ApLineRow {
  id: string; invoice_id: string; description: string; quantity: number; net_cents: number; vat_code: VatCode; vat_cents: number;
  gl_account: string | null; cost_center: string | null;
}

/** Finds the supplier by VAT number, KvK, IBAN, then name. */
export async function resolveVendor(p: { supplierVat?: string | null; supplierKvk?: string | null; supplierIban?: string | null; supplierName?: string | null }): Promise<VendorRow | null> {
  const norm = (s: string | null | undefined) => (s ?? "").replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  const vendors = await all<VendorRow>("SELECT * FROM vendors WHERE active = 1");
  return (
    (p.supplierVat && vendors.find((v) => norm(v.vat_number) === norm(p.supplierVat))) ||
    (p.supplierKvk && vendors.find((v) => norm(v.kvk) === norm(p.supplierKvk))) ||
    (p.supplierIban && vendors.find((v) => normalizeIban(v.iban) === normalizeIban(p.supplierIban))) ||
    (p.supplierName &&
      vendors.find((v) => {
        const a = p.supplierName!.toLowerCase();
        const b = v.name.toLowerCase();
        return a.includes(b) || b.includes(a) || (v.match_keywords ?? "").split(",").some((k) => k.trim() && a.includes(k.trim()));
      })) ||
    null
  );
}

export interface IngestOptions {
  source: "UBL" | "PDF_AI" | "MANUAL";
  enteredBy: string | null;
  fileName?: string | null;
  confidence?: number | null;
  receivedAt?: string;
}

/** Creates a supplier invoice from parsed data, codes it with the supplier defaults and runs the controls. */
export async function ingestInvoice(parsed: ParsedInvoice, opts: IngestOptions): Promise<string> {
  await requireCan(opts.enteredBy, "invoice:enter");
  const vendor = await resolveVendor(parsed);
  const id = newId("ap");
  const dueDate = parsed.dueDate ?? addDays(parsed.invoiceDate, vendor?.payment_terms_days ?? 30);
  await tx(async () => {
    await run(
      `INSERT INTO ap_invoices (id, vendor_id, vendor_name_raw, invoice_number, invoice_date, due_date, currency, net_cents, vat_cents, gross_cents,
        status, source, file_name, extraction_confidence, entered_by, received_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'RECEIVED', ?, ?, ?, ?, ?)`,
      id, vendor?.id ?? null, parsed.supplierName, parsed.invoiceNumber, parsed.invoiceDate, dueDate, parsed.currency,
      parsed.netCents, parsed.vatCents, parsed.grossCents, opts.source, opts.fileName ?? null, opts.confidence ?? null,
      opts.enteredBy, opts.receivedAt ?? nowIso(),
    );
    const country = vendor?.country ?? parsed.supplierCountry;
    const lines = parsed.lines.length > 0 ? parsed.lines : [{ description: "Invoice total", quantity: 1, netCents: parsed.netCents, vatPercent: parsed.netCents ? Math.round((parsed.vatCents / parsed.netCents) * 100) : 0, vatCategory: "S" }];
    let vatLeft = parsed.vatCents;
    for (const [i, l] of lines.entries()) {
      const code = vatCodeFromUbl(l.vatCategory, l.vatPercent, country);
      const vat = i === lines.length - 1 ? vatLeft : Math.round((l.netCents * VAT_CODES[code].rate) / 100);
      vatLeft -= vat;
      await run(
        `INSERT INTO ap_invoice_lines (id, invoice_id, description, quantity, net_cents, vat_code, vat_cents, gl_account, cost_center)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        newId("apl"), id, l.description, l.quantity, l.netCents, code, vat, vendor?.default_gl ?? null, vendor?.default_cost_center ?? null,
      );
    }
    await audit(opts.enteredBy, "INVOICE_RECEIVED", "ap_invoice", id, { source: opts.source, file: opts.fileName, vendor: vendor?.name ?? parsed.supplierName });
  });
  await evaluateInvoice(id, opts.enteredBy);
  return id;
}

async function poRows(vendorId: string): Promise<PoForMatch[]> {
  return (await all<any>(
    `SELECT p.*, COALESCE((SELECT SUM(i.net_cents) FROM ap_invoices i WHERE i.po_id = p.id AND i.status NOT IN ('REJECTED','DUPLICATE')), 0) AS consumed
     FROM purchase_orders p WHERE p.vendor_id = ?`, vendorId,
  )).map((p) => ({
    id: p.id, number: p.number, vendorId: p.vendor_id, kind: p.kind, amountCents: p.amount_cents, tolerancePct: p.tolerance_pct,
    validFrom: p.valid_from, validTo: p.valid_to, status: p.status, consumedCents: p.consumed,
  }));
}

/** Runs all controls and routes the invoice: exception queue, approval workflow or touchless approval. */
export async function evaluateInvoice(id: string, actor: string | null): Promise<void> {
  const inv = await get<ApInvoiceRow>("SELECT * FROM ap_invoices WHERE id = ?", id);
  if (!inv || ["APPROVED", "SCHEDULED", "PAID", "REJECTED", "DUPLICATE"].includes(inv.status)) return;
  const vendor = inv.vendor_id ? await get<VendorRow>("SELECT * FROM vendors WHERE id = ?", inv.vendor_id) ?? null : null;
  const lines = await all<ApLineRow>("SELECT * FROM ap_invoice_lines WHERE invoice_id = ?", id);

  // Only invoices received before this one count as originals.
  const older = (await all<any>(
    "SELECT id, vendor_id, invoice_number, invoice_date, gross_cents FROM ap_invoices WHERE status NOT IN ('REJECTED','DUPLICATE') AND received_at < ? AND id <> ?",
    inv.received_at, inv.id,
  )).map((e) => ({ id: e.id, vendorId: e.vendor_id, invoiceNumber: e.invoice_number, invoiceDate: e.invoice_date, grossCents: e.gross_cents }));
  const duplicate = findDuplicate(
    { id: inv.id, vendorId: inv.vendor_id, invoiceNumber: inv.invoice_number, invoiceDate: inv.invoice_date, grossCents: inv.gross_cents },
    older,
  );

  let poId = inv.po_id;
  let match = matchInvoiceToPo({ netCents: inv.net_cents, invoiceDate: inv.invoice_date }, null, vendor ? vendor.po_required === 1 : true);
  if (vendor) {
    const pos = (await poRows(vendor.id)).map((p) => (p.id === inv.po_id ? { ...p, consumedCents: p.consumedCents - inv.net_cents } : { ...p, consumedCents: p.consumedCents }));
    const po = (inv.po_id && pos.find((p) => p.id === inv.po_id)) || selectPo({ netCents: inv.net_cents, invoiceDate: inv.invoice_date }, pos);
    match = matchInvoiceToPo({ netCents: inv.net_cents, invoiceDate: inv.invoice_date }, po ?? null, vendor.po_required === 1);
    poId = po?.id ?? null;
  }

  const checks = runChecks({
    vendor: vendor ? { name: vendor.name, country: vendor.country, iban: vendor.iban, ibanVerified: vendor.iban_verified === 1, paymentMethod: vendor.payment_method } : null,
    netCents: inv.net_cents, vatCents: inv.vat_cents, grossCents: inv.gross_cents,
    lines: lines.map((l) => ({ netCents: l.net_cents, vatCents: l.vat_cents, vatCode: l.vat_code, glAccount: l.gl_account, costCenter: l.cost_center })),
    invoiceDate: inv.invoice_date, dueDate: inv.due_date, today: today(), duplicate, match,
  });
  let required = requiredApprovals(inv.net_cents, checks, await policy());
  // Touchless only for established suppliers (on file for 30+ days or already paid): a new supplier's invoice is always seen by a person.
  const knownSupplier = vendor
    ? vendor.created_at.slice(0, 10) <= addDays(today(), -30) ||
      ((await get<{ n: number }>("SELECT COUNT(*) AS n FROM ap_invoices WHERE vendor_id = ? AND id <> ? AND status IN ('APPROVED','SCHEDULED','PAID')", vendor.id, id))?.n ?? 0) > 0
    : false;
  if (required.length === 0 && !knownSupplier && !checks.some((c) => c.status === "FAIL")) required = ["BUDGET_OWNER"];
  const failed = checks.some((c) => c.status === "FAIL");
  const decisions = await all<{ role: Role; decision: string }>("SELECT role, decision FROM approvals WHERE invoice_id = ? AND decision = 'APPROVED'", id);
  const pending = nextPendingRole(required, decisions.map((d) => d.role));

  const status = failed ? "EXCEPTION" : pending ? "PENDING_APPROVAL" : "APPROVED";
  await run("UPDATE ap_invoices SET checks_json = ?, required_approvals_json = ?, po_id = ?, status = ? WHERE id = ?",
    JSON.stringify(checks), JSON.stringify(required), poId, status, id);
  await audit(actor, "CONTROLS_RUN", "ap_invoice", id, { result: status, failed: checks.filter((c) => c.status !== "PASS").map((c) => c.id) });
  if (status === "APPROVED") await finalizeApproval(id, actor, required.length === 0);
}

export async function policy() {
  const s = async (k: string, d: number) => Number((await get<{ value: string }>("SELECT value FROM settings WHERE key = ?", k))?.value ?? d);
  return {
    touchlessMaxCents: await s("touchless_max_cents", 50_000),
    budgetOwnerMaxCents: await s("budget_owner_max_cents", 250_000),
    financeMaxCents: await s("finance_max_cents", 1_000_000),
  };
}

async function finalizeApproval(id: string, actor: string | null, touchless: boolean): Promise<void> {
  const inv = (await get<ApInvoiceRow>("SELECT * FROM ap_invoices WHERE id = ?", id))!;
  const lines = await all<ApLineRow>("SELECT * FROM ap_invoice_lines WHERE invoice_id = ?", id);
  await run("UPDATE ap_invoices SET status = 'APPROVED', approved_at = ? WHERE id = ?", nowIso(), id);
  await post("AP_INVOICE", id, inv.invoice_date, `Supplier invoice ${inv.invoice_number}`, postApInvoice({
    grossCents: inv.gross_cents,
    lines: lines.map((l) => ({ netCents: l.net_cents, vatCents: l.vat_cents, vatCode: l.vat_code, glAccount: l.gl_account!, costCenter: l.cost_center })),
  }));
  await run("UPDATE ap_invoices SET posted = 1 WHERE id = ?", id);
  await audit(actor, touchless ? "AUTO_APPROVED" : "APPROVED", "ap_invoice", id, touchless ? { rule: "matched, controls passed, under touchless limit" } : undefined);
}

async function mainCostCenter(id: string): Promise<string | null> {
  return (await get<{ cost_center: string | null }>(
    "SELECT cost_center FROM ap_invoice_lines WHERE invoice_id = ? ORDER BY net_cents DESC LIMIT 1", id,
  ))?.cost_center ?? null;
}

export async function approvalStatus(id: string, userId: string) {
  const inv = await get<ApInvoiceRow>("SELECT * FROM ap_invoices WHERE id = ?", id);
  const user = await get<{ id: string; role: Role; cost_center: string | null }>("SELECT * FROM users WHERE id = ? AND active = 1", userId);
  if (!inv || !user || inv.status !== "PENDING_APPROVAL") return { ok: false, reason: "Not waiting for approval" };
  const decisions = await all<{ user_id: string; role: Role }>("SELECT user_id, role FROM approvals WHERE invoice_id = ? AND decision = 'APPROVED'", id);
  return canApprove(
    { id: user.id, role: user.role, costCenters: (await all<{ code: string }>("SELECT code FROM cost_centers WHERE owner_id = ?", user.id)).map((c) => c.code) },
    { enteredBy: inv.entered_by, costCenter: await mainCostCenter(id), required: JSON.parse(inv.required_approvals_json ?? "[]") },
    decisions.map((d) => ({ userId: d.user_id, role: d.role })),
  );
}

export async function approveInvoice(id: string, userId: string, comment: string | null): Promise<void> {
  const check = await approvalStatus(id, userId);
  if (!check.ok) throw new Error(check.reason);
  const inv = (await get<ApInvoiceRow>("SELECT * FROM ap_invoices WHERE id = ?", id))!;
  const required: Role[] = JSON.parse(inv.required_approvals_json ?? "[]");
  const done = (await all<{ role: Role }>("SELECT role FROM approvals WHERE invoice_id = ? AND decision = 'APPROVED'", id)).map((d) => d.role);
  const role = nextPendingRole(required, done)!;
  await tx(async () => {
    await run("INSERT INTO approvals (id, invoice_id, role, user_id, decision, comment, decided_at) VALUES (?, ?, ?, ?, 'APPROVED', ?, ?)",
      newId("apr"), id, role, userId, comment, nowIso());
    await audit(userId, "APPROVAL_GIVEN", "ap_invoice", id, { role, comment });
    if (!nextPendingRole(required, [...done, role])) await finalizeApproval(id, userId, false);
  });
}

export async function rejectInvoice(id: string, userId: string, reason: string, duplicate = false): Promise<void> {
  const inv = await get<ApInvoiceRow>("SELECT * FROM ap_invoices WHERE id = ?", id);
  await requireCan(userId, "invoice:reject");
  if (!inv || ["APPROVED", "SCHEDULED", "PAID"].includes(inv.status)) throw new Error("This invoice can no longer be rejected");
  await tx(async () => {
    if (inv.status === "PENDING_APPROVAL") {
      const user = (await get<{ role: Role }>("SELECT role FROM users WHERE id = ?", userId))!;
      await run("INSERT INTO approvals (id, invoice_id, role, user_id, decision, comment, decided_at) VALUES (?, ?, ?, ?, 'REJECTED', ?, ?)",
        newId("apr"), id, user.role, userId, reason, nowIso());
    }
    await run("UPDATE ap_invoices SET status = ? WHERE id = ?", duplicate ? "DUPLICATE" : "REJECTED", id);
    await audit(userId, duplicate ? "MARKED_DUPLICATE" : "REJECTED", "ap_invoice", id, { reason });
  });
}

export async function updateCoding(
  id: string,
  userId: string,
  changes: { vendorId?: string | null; poId?: string | null; dueDate?: string; lines: { id: string; glAccount: string; costCenter: string; vatCode: VatCode }[] },
): Promise<void> {
  const inv = await get<ApInvoiceRow>("SELECT * FROM ap_invoices WHERE id = ?", id);
  await requireCan(userId, "invoice:enter");
  if (!inv || !["RECEIVED", "EXCEPTION", "PENDING_APPROVAL"].includes(inv.status)) throw new Error("Invoice is locked");
  await tx(async () => {
    if (changes.vendorId !== undefined) await run("UPDATE ap_invoices SET vendor_id = ? WHERE id = ?", changes.vendorId, id);
    if (changes.poId !== undefined) await run("UPDATE ap_invoices SET po_id = ? WHERE id = ?", changes.poId, id);
    if (changes.dueDate) await run("UPDATE ap_invoices SET due_date = ? WHERE id = ?", changes.dueDate, id);
    for (const l of changes.lines) {
      await run("UPDATE ap_invoice_lines SET gl_account = ?, cost_center = ?, vat_code = ? WHERE id = ? AND invoice_id = ?",
        l.glAccount, l.costCenter, l.vatCode, l.id, id);
    }
    // Coding changed: previous approvals no longer apply.
    await run("DELETE FROM approvals WHERE invoice_id = ?", id);
    await audit(userId, "CODING_UPDATED", "ap_invoice", id, changes);
  });
  await evaluateInvoice(id, userId);
}

export async function listInvoices(status?: string) {
  const where = status ? "WHERE i.status = ?" : "";
  const params = status ? [status] : [];
  return await all<ApInvoiceRow>(
    `SELECT i.*, v.name AS vendor_name, p.number AS po_number FROM ap_invoices i
     LEFT JOIN vendors v ON v.id = i.vendor_id LEFT JOIN purchase_orders p ON p.id = i.po_id
     ${where} ORDER BY i.received_at DESC`, ...params,
  );
}

export async function invoiceDetail(id: string) {
  const inv = await get<ApInvoiceRow>(
    `SELECT i.*, v.name AS vendor_name, p.number AS po_number FROM ap_invoices i
     LEFT JOIN vendors v ON v.id = i.vendor_id LEFT JOIN purchase_orders p ON p.id = i.po_id WHERE i.id = ?`, id,
  );
  if (!inv) return null;
  return {
    invoice: inv,
    vendor: inv.vendor_id ? await get<VendorRow>("SELECT * FROM vendors WHERE id = ?", inv.vendor_id) ?? null : null,
    lines: await all<ApLineRow>("SELECT * FROM ap_invoice_lines WHERE invoice_id = ?", id),
    checks: JSON.parse(inv.checks_json ?? "[]") as Check[],
    required: JSON.parse(inv.required_approvals_json ?? "[]") as Role[],
    approvals: await all<{ role: string; user_name: string; decision: string; comment: string | null; decided_at: string }>(
      "SELECT a.*, u.name AS user_name FROM approvals a JOIN users u ON u.id = a.user_id WHERE invoice_id = ? ORDER BY decided_at", id,
    ),
    pos: inv.vendor_id ? await all<{ id: string; number: string; description: string }>("SELECT id, number, description FROM purchase_orders WHERE vendor_id = ? ORDER BY number", inv.vendor_id) : [],
  };
}

export async function approvalQueue(userId: string) {
  const queue: ApInvoiceRow[] = [];
  for (const i of await listInvoices("PENDING_APPROVAL")) {
    if ((await approvalStatus(i.id, userId)).ok) queue.push(i);
  }
  return queue;
}
