"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { currentUser } from "@/lib/session";
import { authMode } from "@/lib/auth/mode";
import { isDemo } from "@/lib/env";
import { requireCan } from "@/lib/services/access";
import { createUser, setUserRole, setUserActive, setCostCenterOwner } from "@/lib/services/users";
import { today } from "@/lib/db";
import { toCents } from "@/lib/domain/money";
import { parseUbl, type ParsedInvoice } from "@/lib/domain/ubl";
import { ingestInvoice, approveInvoice, rejectInvoice, updateCoding, evaluateInvoice } from "@/lib/services/ap";
import { createPaymentRun } from "@/lib/services/payments";
import { importCamt, applyMatch, manualMatch, ignoreTransaction } from "@/lib/services/bank";
import { importServiceInvoices, importZzpInvoices, runDunning } from "@/lib/services/ar";
import { syncPlatform } from "@/lib/services/platform";
import { releaseWriteback, retryWriteback, sendWritebacks } from "@/lib/services/writeback";
import { changeVendorIban, verifyVendorIban, createPurchaseOrder, createVendor } from "@/lib/services/masterdata";
import { extractInvoiceFromPdf } from "@/lib/extract/pdf";
import { simulateBankStatement } from "@/lib/demo/simulate";
import type { VatCode } from "@/lib/domain/vat";

function back(path: string, params: Record<string, string>): never {
  revalidatePath("/", "layout");
  const q = new URLSearchParams(params).toString();
  redirect(`${path}${path.includes("?") ? "&" : "?"}${q}`);
}

type Outcome = string | { to: string; message: string };

async function attempt(path: string, fn: () => Promise<Outcome> | Outcome): Promise<never> {
  let out: Outcome;
  try {
    out = await fn();
  } catch (e) {
    back(path, { error: e instanceof Error ? e.message : String(e) });
  }
  if (typeof out === "string") back(path, { ok: out });
  back(out.to, { ok: out.message });
}

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

export async function switchUser(form: FormData) {
  // Demo only: with personal login nobody can act as someone else.
  if (authMode() !== "demo") redirect("/");
  (await cookies()).set("erp_user", str(form, "user"), { path: "/", sameSite: "lax" });
  redirect(str(form, "back") || "/");
}

export async function uploadInvoice(form: FormData) {
  const me = await currentUser();
  const file = form.get("file");
  await attempt("/inbox", async () => {
    if (!(file instanceof File) || file.size === 0) throw new Error("Choose a UBL (.xml) or PDF file");
    const buf = Buffer.from(await file.arrayBuffer());
    let id: string;
    if (file.name.toLowerCase().endsWith(".xml")) {
      id = await ingestInvoice(parseUbl(buf.toString("utf8")), { source: "UBL", enteredBy: me.id, fileName: file.name, confidence: 1 });
    } else if (buf.subarray(0, 4).toString() === "%PDF") {
      const { invoice, confidence } = await extractInvoiceFromPdf(buf);
      id = await ingestInvoice(invoice, { source: "PDF_AI", enteredBy: me.id, fileName: file.name, confidence });
    } else throw new Error("Only UBL e-invoices (.xml) and PDF files are accepted");
    return { to: `/invoices/${id}`, message: `Invoice read from ${file.name} and checked` };
  });
}

export async function manualInvoice(form: FormData) {
  const me = await currentUser();
  await attempt("/inbox", async () => {
    const net = toCents(str(form, "net"));
    const vatPct = Number(str(form, "vatPct") || "21");
    const vat = Math.round((net * vatPct) / 100);
    const parsed: ParsedInvoice = {
      supplierName: str(form, "supplier"), supplierCountry: str(form, "country") || "NL", supplierVat: null, supplierKvk: null, supplierIban: null,
      invoiceNumber: str(form, "number"), invoiceDate: str(form, "date"), dueDate: str(form, "due") || null, currency: "EUR",
      netCents: net, vatCents: vat, grossCents: net + vat, orderReference: null,
      lines: [{ description: str(form, "description") || "Invoice", quantity: 1, netCents: net, vatPercent: vatPct, vatCategory: vatPct > 0 ? "S" : "AE" }],
    };
    if (!parsed.supplierName || !parsed.invoiceNumber || !parsed.invoiceDate || !net) throw new Error("Supplier, number, date and amount are required");
    const id = await ingestInvoice(parsed, { source: "MANUAL", enteredBy: me.id });
    return { to: `/invoices/${id}`, message: `Invoice ${parsed.invoiceNumber} registered and checked` };
  });
}

export async function approve(form: FormData) {
  const me = await currentUser();
  const id = str(form, "id");
  await attempt(`/invoices/${id}`, async () => {
    await approveInvoice(id, me.id, str(form, "comment") || null);
    return "Approval recorded";
  });
}

export async function reject(form: FormData) {
  const me = await currentUser();
  const id = str(form, "id");
  await attempt(`/invoices/${id}`, async () => {
    const reason = str(form, "reason");
    if (!reason) throw new Error("Give a reason so the supplier and the auditor can follow the decision");
    await rejectInvoice(id, me.id, reason, form.get("duplicate") === "1");
    return form.get("duplicate") === "1" ? "Marked as duplicate" : "Invoice rejected";
  });
}

export async function saveCoding(form: FormData) {
  const me = await currentUser();
  const id = str(form, "id");
  await attempt(`/invoices/${id}`, async () => {
    const lineIds = form.getAll("lineId").map(String);
    await updateCoding(id, me.id, {
      vendorId: str(form, "vendorId") || null,
      poId: str(form, "poId") || null,
      dueDate: str(form, "dueDate") || undefined,
      lines: lineIds.map((lid) => ({
        id: lid,
        glAccount: str(form, `gl_${lid}`),
        costCenter: str(form, `cc_${lid}`),
        vatCode: str(form, `vat_${lid}`) as VatCode,
      })),
    });
    return "Coding saved and controls run again";
  });
}

export async function recheck(form: FormData) {
  const me = await currentUser();
  const id = str(form, "id");
  await attempt(`/invoices/${id}`, async () => {
    await requireCan(me.id, "invoice:enter");
    await evaluateInvoice(id, me.id);
    return "Controls run again";
  });
}

export async function createRun(form: FormData) {
  const me = await currentUser();
  await attempt("/payments", async () => {
    const ids = form.getAll("invoice").map(String);
    await createPaymentRun(ids, str(form, "date") || today(), me.id);
    return `Payment run created with ${ids.length} invoice(s). Download the SEPA file and upload it in the bank.`;
  });
}

export async function uploadStatement(form: FormData) {
  const me = await currentUser();
  const file = form.get("file");
  await attempt("/bank", async () => {
    if (!(file instanceof File) || file.size === 0) throw new Error("Choose a CAMT.053 (.xml) file");
    const r = await importCamt(Buffer.from(await file.arrayBuffer()).toString("utf8"), file.name, me.id);
    return `${r.imported} transactions imported, ${r.matched} matched and booked automatically. Lines still to review: ${r.suggested + r.unmatched}.`;
  });
}

export async function simulateStatement() {
  const me = await currentUser();
  await attempt("/bank", async () => {
    if (!isDemo()) throw new Error("Only the demo can simulate a bank statement");
    const r = await simulateBankStatement(me.id);
    return `Demo statement imported: ${r.imported} transactions, ${r.matched} matched and booked automatically. Lines still to review: ${r.suggested + r.unmatched}.`;
  });
}

export async function confirmMatch(form: FormData) {
  const me = await currentUser();
  await attempt("/bank", async () => {
    await applyMatch(str(form, "tx"), me.id);
    return "Match confirmed and booked";
  });
}

export async function matchByHand(form: FormData) {
  const me = await currentUser();
  await attempt("/bank", async () => {
    const target = str(form, "target");
    if (!target) throw new Error("Choose what this transaction pays");
    const [type, id] = target.split(":");
    await manualMatch(str(form, "tx"), type as "AP_INVOICE" | "AR_INVOICE" | "BANK_FEE", id || null, me.id);
    return "Transaction matched and booked";
  });
}

export async function ignoreTx(form: FormData) {
  const me = await currentUser();
  await attempt("/bank", async () => {
    await ignoreTransaction(str(form, "tx"), me.id);
    return "Transaction set aside";
  });
}

export async function importAr(form: FormData) {
  const me = await currentUser();
  const file = form.get("file");
  const kind = str(form, "kind");
  const path = kind === "zzp" ? "/receivables/professionals" : "/receivables";
  await attempt(path, async () => {
    if (!(file instanceof File) || file.size === 0) throw new Error("Choose a CSV export from the platform");
    const csv = Buffer.from(await file.arrayBuffer()).toString("utf8");
    if (kind === "zzp") return `${await importZzpInvoices(csv, me.id)} professional invoices imported`;
    const r = await importServiceInvoices(csv, me.id);
    return `${r.created} new invoices, ${r.updated} updated`;
  });
}

export async function dunning() {
  const me = await currentUser();
  await attempt("/receivables", async () => `${await runDunning(me.id)} dunning letter(s) recorded`);
}

export async function newIban(form: FormData) {
  const me = await currentUser();
  await attempt("/vendors", async () => {
    await changeVendorIban(str(form, "vendor"), str(form, "iban"), me.id);
    return "IBAN changed. Payments to this supplier are blocked until a colleague verifies it.";
  });
}

export async function verifyIban(form: FormData) {
  const me = await currentUser();
  await attempt("/vendors", async () => {
    await verifyVendorIban(str(form, "vendor"), me.id);
    return "IBAN verified. Waiting invoices were checked again.";
  });
}

export async function newPo(form: FormData) {
  const me = await currentUser();
  await attempt("/purchase-orders", async () => {
    const kind = str(form, "kind") as "ONE_OFF" | "SUBSCRIPTION";
    await createPurchaseOrder({
      vendorId: str(form, "vendor"), description: str(form, "description"), kind, period: kind === "SUBSCRIPTION" ? "MONTHLY" : null,
      amountCents: toCents(str(form, "amount")), costCenter: str(form, "cc"), glAccount: str(form, "gl"),
      validFrom: str(form, "from") || today(), validTo: str(form, "to") || null, tolerancePct: Number(str(form, "tolerance") || "5"),
    }, me.id);
    return "Purchase order created";
  });
}

export async function newVendor(form: FormData) {
  const me = await currentUser();
  await attempt("/vendors", async () => {
    await createVendor({
      name: str(form, "name"), country: str(form, "country") || "NL", kvk: str(form, "kvk") || null, vatNumber: str(form, "vat") || null,
      iban: str(form, "iban") || null, paymentMethod: str(form, "method") || "TRANSFER", termsDays: Number(str(form, "terms") || "30"),
      gl: str(form, "gl"), costCenter: str(form, "cc"), poRequired: form.get("po") === "1",
    }, me.id);
    return "Supplier created. Link waiting invoices to it from the invoice's Coding section; a colleague must verify the IBAN before payment.";
  });
}

export async function resetDemoData() {
  if (!isDemo() || process.env.DEMO_RESET !== "1") redirect("/");
  const { resetDemo } = await import("@/lib/bootstrap");
  await resetDemo();
  (await cookies()).set("erp_user", "u_clerk", { path: "/", sameSite: "lax" });
  revalidatePath("/", "layout");
  redirect("/?ok=Demo+data+reset");
}

export async function addUser(form: FormData) {
  const me = await currentUser();
  await attempt("/users", async () => {
    await createUser({ name: str(form, "name"), email: str(form, "email"), role: str(form, "role") }, me.id);
    return "Person added. They can sign in once they have a sign-in account for this e-mail address.";
  });
}

export async function changeRole(form: FormData) {
  const me = await currentUser();
  await attempt("/users", async () => {
    await setUserRole(str(form, "user"), str(form, "role"), me.id);
    return "Role changed";
  });
}

export async function toggleUser(form: FormData) {
  const me = await currentUser();
  await attempt("/users", async () => {
    const active = str(form, "active") === "1";
    await setUserActive(str(form, "user"), active, me.id);
    return active ? "Account reactivated" : "Account deactivated: this person can no longer sign in or act";
  });
}

export async function assignCostCenter(form: FormData) {
  const me = await currentUser();
  await attempt("/users", async () => {
    await setCostCenterOwner(str(form, "code"), str(form, "user") || null, me.id);
    return "Budget owner saved";
  });
}

export async function syncNow() {
  const me = await currentUser();
  await attempt("/receivables", async () => {
    const r = await syncPlatform(me.id);
    if (!r.ran) return "A collection is already running";
    if (r.error) throw new Error(`Collection failed: ${r.error}`);
    const sent = await sendWritebacks();
    return `Platform: ${r.service?.created ?? 0} new and ${r.service?.updated ?? 0} updated fee invoices, ${(r.professional?.created ?? 0) + (r.professional?.updated ?? 0)} professionals' invoices read` +
      (sent.sent ? `, ${sent.sent} payment(s) reported` : "");
  });
}

export async function releaseReport(form: FormData) {
  const me = await currentUser();
  await attempt("/bank", async () => {
    await releaseWriteback(str(form, "id"), me.id);
    const r = await sendWritebacks();
    return r.sent ? "Payment reported to the platform" : "Released; it will be reported at the next run";
  });
}

export async function retryReport(form: FormData) {
  const me = await currentUser();
  await attempt("/bank", async () => {
    await retryWriteback(str(form, "id"), me.id);
    const r = await sendWritebacks();
    return r.sent ? "Payment reported to the platform" : "Back in the queue; it will be tried again at the next run";
  });
}
