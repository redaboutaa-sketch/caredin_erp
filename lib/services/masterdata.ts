import { all, get, run, newId, nowIso, tx } from "../db";
import { audit } from "./audit";
import { requireCan } from "./access";
import { normalizeIban, isValidIban } from "../domain/iban";
import { evaluateInvoice } from "./ap";

export const users = () => all<{ id: string; name: string; email: string; role: string; cost_center: string | null }>("SELECT * FROM users WHERE active = 1 ORDER BY name");
export const user = (id: string) => get<{ id: string; name: string; email: string; role: string; cost_center: string | null }>("SELECT * FROM users WHERE id = ?", id);
export const glAccounts = () => all<{ code: string; name: string; type: string }>("SELECT * FROM gl_accounts ORDER BY code");
export const costCenters = () => all<{ code: string; name: string; owner_id: string | null; owner_name: string | null; annual_budget_cents: number }>(
  "SELECT c.*, u.name AS owner_name FROM cost_centers c LEFT JOIN users u ON u.id = c.owner_id ORDER BY code",
);

export async function vendors() {
  return await all<any>(
    `SELECT v.*, (SELECT COUNT(*) FROM ap_invoices i WHERE i.vendor_id = v.id) AS invoice_count,
       (SELECT COALESCE(SUM(i.net_cents),0) FROM ap_invoices i WHERE i.vendor_id = v.id AND i.status IN ('APPROVED','SCHEDULED','PAID')) AS spend_cents
     FROM vendors v ORDER BY v.name`,
  );
}

/** A changed IBAN blocks payments until a second person verifies it by phone (classic invoice fraud). */
export async function changeVendorIban(vendorId: string, iban: string, actor: string): Promise<void> {
  await requireCan(actor, "vendor:edit");
  if (!isValidIban(iban)) throw new Error("This IBAN is not valid");
  await run("UPDATE vendors SET iban = ?, iban_changed_at = ?, iban_verified = 0 WHERE id = ?", normalizeIban(iban), nowIso(), vendorId);
  await audit(actor, "VENDOR_IBAN_CHANGED", "vendor", vendorId, { iban: normalizeIban(iban) });
}

export async function verifyVendorIban(vendorId: string, actor: string): Promise<void> {
  await requireCan(actor, "vendor:verify_iban");
  const last = await get<{ actor: string | null }>(
    "SELECT actor FROM audit_log WHERE entity = 'vendor' AND entity_id = ? AND action = 'VENDOR_IBAN_CHANGED' ORDER BY at DESC LIMIT 1", vendorId,
  );
  if (last?.actor === actor) throw new Error("Segregation of duties: another person must verify an IBAN you changed");
  await run("UPDATE vendors SET iban_verified = 1 WHERE id = ?", vendorId);
  await audit(actor, "VENDOR_IBAN_VERIFIED", "vendor", vendorId, { method: "call-back to known phone number" });
  for (const inv of await all<{ id: string }>("SELECT id FROM ap_invoices WHERE vendor_id = ? AND status IN ('EXCEPTION','PENDING_APPROVAL','RECEIVED')", vendorId)) {
    await evaluateInvoice(inv.id, actor);
  }
}

export async function purchaseOrders() {
  return await all<any>(
    `SELECT p.*, v.name AS vendor_name, u.name AS requester,
       COALESCE((SELECT SUM(i.net_cents) FROM ap_invoices i WHERE i.po_id = p.id AND i.status NOT IN ('REJECTED','DUPLICATE')), 0) AS invoiced_cents,
       (SELECT COUNT(*) FROM ap_invoices i WHERE i.po_id = p.id) AS invoice_count
     FROM purchase_orders p JOIN vendors v ON v.id = p.vendor_id LEFT JOIN users u ON u.id = p.requested_by ORDER BY p.number`,
  );
}

export async function createPurchaseOrder(input: {
  vendorId: string; description: string; kind: "ONE_OFF" | "SUBSCRIPTION"; period: string | null; amountCents: number;
  costCenter: string; glAccount: string; validFrom: string; validTo: string | null; tolerancePct: number;
}, actor: string): Promise<string> {
  await requireCan(actor, "po:create");
  const id = newId("po");
  const n = ((await get<{ n: number }>("SELECT COUNT(*) AS n FROM purchase_orders"))?.n ?? 0) + 1;
  const number = `${input.kind === "SUBSCRIPTION" ? "CT" : "PO"}-${new Date().getFullYear()}-${String(n).padStart(4, "0")}`;
  await tx(async () => {
    await run(`INSERT INTO purchase_orders (id, number, vendor_id, description, kind, period, amount_cents, tolerance_pct, cost_center, gl_account, valid_from, valid_to,
          status, requested_by, approved_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'OPEN', ?, ?, ?)`,
      id, number, input.vendorId, input.description, input.kind, input.period, input.amountCents, input.tolerancePct, input.costCenter,
      input.glAccount, input.validFrom, input.validTo, actor, actor, nowIso());
    await audit(actor, "PO_CREATED", "purchase_order", id, { number, amount: input.amountCents });
  });
  // Invoices waiting for a PO from this supplier are re-checked straight away.
  for (const inv of await all<{ id: string }>("SELECT id FROM ap_invoices WHERE vendor_id = ? AND status IN ('EXCEPTION','PENDING_APPROVAL')", input.vendorId)) {
    await evaluateInvoice(inv.id, actor);
  }
  return id;
}

export async function createVendor(input: {
  name: string; country: string; kvk: string | null; vatNumber: string | null; iban: string | null; paymentMethod: string;
  termsDays: number; gl: string; costCenter: string; poRequired: boolean;
}, actor: string): Promise<string> {
  await requireCan(actor, "vendor:edit");
  if (!input.name) throw new Error("Give the supplier's name");
  if (input.paymentMethod === "TRANSFER" && (!input.iban || !isValidIban(input.iban))) throw new Error("A supplier paid by transfer needs a valid IBAN");
  const id = newId("v");
  // A new bank account is unverified until a second person confirms it, like an IBAN change.
  await run(`INSERT INTO vendors (id, name, country, kvk, vat_number, iban, iban_changed_at, iban_verified, default_gl, default_cost_center, payment_method,
        payment_terms_days, po_required, match_keywords, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id, input.name, input.country.toUpperCase(), input.kvk, input.vatNumber, input.iban ? normalizeIban(input.iban) : null,
    input.iban ? nowIso() : null, input.iban ? 0 : 1, input.gl, input.costCenter, input.paymentMethod, input.termsDays,
    input.poRequired ? 1 : 0, input.name.toLowerCase().split(/\s+/)[0], nowIso());
  await audit(actor, "VENDOR_CREATED", "vendor", id, { name: input.name });
  if (input.iban) await audit(actor, "VENDOR_IBAN_CHANGED", "vendor", id, { iban: normalizeIban(input.iban) });
  return id;
}
