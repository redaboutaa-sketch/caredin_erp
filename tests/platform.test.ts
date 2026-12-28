// Collection from the platform and payment write-back, against the stand-in
// server in fake-platform/ (written from docs/05-integration-spec.md).

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { startFakePlatform, type FakePlatform } from "../fake-platform/server";
import { environmentProblems } from "@/lib/env";

process.env.ERP_DB_PATH = ":memory:";
process.env.ERP_TODAY = "2026-12-15";

let fake: FakePlatform;
let db: typeof import("@/lib/db");
let platform: typeof import("@/lib/services/platform");
let wb: typeof import("@/lib/services/writeback");
let bank: typeof import("@/lib/services/bank");
const CLERK = "u_clerk", MANAGER = "u_fin", BUDGET = "u_plat";

const useKey = (key: string) => { process.env.CAREDIN_API_KEY = key; };
const n = async (sql: string, ...p: any[]) => (await db.get<{ n: number }>(sql, ...p))!.n;

/** A statement with one incoming payment, as the bank would send it. */
function statement(id: string, amountCents: number, remittance: string, name = "ZORGGROEP DE LINDE") {
  const eur = (amountCents / 100).toFixed(2);
  return `<?xml version="1.0"?><Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.02"><BkToCstmrStmt><Stmt><Id>${id}</Id>
  <Acct><Id><IBAN>NL91ABNA0417164300</IBAN></Id></Acct>
  <Bal><Tp><CdOrPrtry><Cd>OPBD</Cd></CdOrPrtry></Tp><Amt Ccy="EUR">0.00</Amt><CdtDbtInd>CRDT</CdtDbtInd><Dt><Dt>2026-12-14</Dt></Dt></Bal>
  <Bal><Tp><CdOrPrtry><Cd>CLBD</Cd></CdOrPrtry></Tp><Amt Ccy="EUR">${eur}</Amt><CdtDbtInd>CRDT</CdtDbtInd><Dt><Dt>2026-12-14</Dt></Dt></Bal>
  <Ntry><Amt Ccy="EUR">${eur}</Amt><CdtDbtInd>CRDT</CdtDbtInd><BookgDt><Dt>2026-12-14</Dt></BookgDt>
  <NtryDtls><TxDtls><RltdPties><Dbtr><Nm>${name}</Nm></Dbtr><DbtrAcct><Id><IBAN>NL02ABNA0123456789</IBAN></Id></DbtrAcct></RltdPties>
  <RmtInf><Ustrd>${remittance}</Ustrd></RmtInf></TxDtls></NtryDtls></Ntry></Stmt></BkToCstmrStmt></Document>`;
}
const invoice = (number: string) => db.get<any>("SELECT * FROM ar_invoices WHERE invoice_number = ?", number);
const report = (number: string) => db.get<any>("SELECT * FROM payment_writebacks WHERE invoice_number = ?", number);
const gross = (number: string) => { const i = fake.serviceInvoices.find((x) => x.number === number)!; return i.net_cents + i.vat_cents; };
const makeDue = () => db.run("UPDATE payment_writebacks SET next_attempt_at = '2000-01-01T00:00:00.000Z' WHERE status = 'PENDING'");

beforeAll(async () => {
  fake = await startFakePlatform();
  process.env.CAREDIN_API_URL = fake.url;
  useKey(fake.writeKey);
  db = await import("@/lib/db");
  await (await import("@/lib/bootstrap")).ensureSeeded();
  platform = await import("@/lib/services/platform");
  wb = await import("@/lib/services/writeback");
  bank = await import("@/lib/services/bank");
});
afterAll(async () => { await fake.close(); });

describe("configuration", () => {
  it("lets a demo call a local or made-up address only", () => {
    expect(environmentProblems({ APP_MODE: "demo", CAREDIN_API_URL: "https://caredin.nl", CAREDIN_API_KEY: "k" }).join()).toMatch(/demo installation must not call a real platform/);
    expect(environmentProblems({ APP_MODE: "demo", CAREDIN_API_URL: "http://127.0.0.1:4010", CAREDIN_API_KEY: "k" })).toEqual([]);
    expect(environmentProblems({ APP_MODE: "demo", CAREDIN_API_URL: "http://fake-platform:4010", CAREDIN_API_KEY: "k" })).toEqual([]);
  });
  it("needs a key, and https in production", () => {
    const prod = { APP_MODE: "production", DATABASE_URL: "postgres://u:p@db:5432/erp", SUPABASE_URL: "https://x.supabase.co", SUPABASE_ANON_KEY: "k", APP_URL: "https://finance.example.nl" };
    expect(environmentProblems({ ...prod, CAREDIN_API_URL: "https://caredin.nl" }).join()).toMatch(/CAREDIN_API_KEY/);
    expect(environmentProblems({ ...prod, CAREDIN_API_URL: "http://caredin.nl", CAREDIN_API_KEY: "k" }).join()).toMatch(/https/);
    expect(environmentProblems({ ...prod, CAREDIN_API_URL: "https://caredin.nl", CAREDIN_API_KEY: "k" })).toEqual([]);
  });
});

describe("agreed format", () => {
  // The platform returns null for what it does not have (docs/07, prompt 9), and may add fields later.
  it("accepts an invoice whose optional fields are empty, and ignores fields it does not know", async () => {
    const { ServiceInvoice, ProfessionalInvoice, Employer } = await import("@/lib/integrations/caredin/client");
    const service = ServiceInvoice.parse({
      id: "sf_x", number: "CS2026-0001", type: "PER_DECLARATIE", period: null, issue_date: "2026-12-01T09:00:00.000Z", due_date: "2026-12-31T09:00:00.000Z",
      hours: null, amount_excl_vat: "3.00", vat_rate: 21, vat_amount: "0.63", amount_incl_vat: "3.63", employer_id: "emp_x", sent_at: null, sent_to: null,
      paid_at: null, paid_registered_by: null, dunning: { reminder_at: null, notice_at: null, final_notice_at: null, collection_needed: false },
      declaration_ids: [], payment_reference: null, updated_at: "2026-12-01T09:00:00.000Z",
    });
    expect(service).toMatchObject({ number: "CS2026-0001", hours: null, paid_at: null });
    expect(service).not.toHaveProperty("payment_reference");
    // Before the professional agreed: no number and no date yet.
    const draft = ProfessionalInvoice.parse({
      id: "dec_x", kind: "DECLARATIE", number: null, issued: false, status: "GOEDGEKEURD", amount: "304.50", submitted_at: null, approved_at: null, auto_approved: false,
      issued_at: null, due_date: null, sent_at: null, paid_at: null, paid_confirmed_by: null, receipt_confirmed_at: null, receipt_problem_at: null,
      collection_needed: false, factored_to: null, professional: { id: "p_x", display_name: "Made-up Name", trade_name: null, kvk: null }, employer_id: "emp_x",
      bundle_id: null, updated_at: "2026-12-01T09:00:00.000Z",
    });
    expect(draft).toMatchObject({ number: null, due_date: null, bundle_id: null });
    expect(Employer.parse({ id: "emp_x", company_name: "Made-up Care", kvk: null, billing_email: null, address: null })).toMatchObject({ kvk: null, billing_email: null });
  });
  it("still refuses an amount that is missing or not a two-decimal text", async () => {
    const { ServiceInvoice } = await import("@/lib/integrations/caredin/client");
    const base = { id: "sf_y", number: "CS2026-0002", issue_date: "2026-12-01T09:00:00.000Z", due_date: "2026-12-31T09:00:00.000Z", vat_amount: "0.63", amount_incl_vat: "3.63",
      employer_id: "emp_x", updated_at: "2026-12-01T09:00:00.000Z" };
    expect(ServiceInvoice.safeParse({ ...base, amount_excl_vat: null }).success).toBe(false);
    expect(ServiceInvoice.safeParse({ ...base, amount_excl_vat: 3 }).success).toBe(false);
    expect(ServiceInvoice.safeParse({ ...base, amount_excl_vat: "3.0" }).success).toBe(false);
  });
});

describe("collecting invoices", () => {
  it("reads every page, books each invoice once and keeps the platform's id", async () => {
    const before = await n("SELECT COUNT(*) AS n FROM ar_invoices");
    const r = await platform.syncPlatform(CLERK);
    expect(r.error).toBeUndefined();
    expect(r.service).toMatchObject({ created: 205, skipped: 1 });
    expect(await n("SELECT COUNT(*) AS n FROM ar_invoices")).toBe(before + 205);
    expect(fake.calls.filter((c) => c.path.endsWith("/service-invoices")).length).toBe(2);
    const inv = await invoice("CS2026-1001");
    expect(inv).toMatchObject({ platform_id: "sf_0001", customer_name: "Zorggroep De Linde", net_cents: 10150, vat_cents: 2132, gross_cents: 12282, due_date: "2026-12-20", posted: 1 });
    expect(await n("SELECT COUNT(*) AS n FROM journal_entries WHERE source_type = 'AR_INVOICE' AND source_id = ?", inv.id)).toBe(1);
  });

  it("never stores a test account", async () => {
    expect(await invoice("CS2026-9999")).toBeUndefined();
    expect(await n("SELECT COUNT(*) AS n FROM ar_invoices WHERE customer_kvk LIKE 'test_%'")).toBe(0);
    expect(await n("SELECT COUNT(*) AS n FROM zzp_invoices WHERE professional = 'Test Persoon'")).toBe(0);
  });

  it("keeps professionals' invoices as a view, without a number before agreement and without data outside the agreed fields", async () => {
    const rows = await db.all<any>("SELECT * FROM zzp_invoices WHERE platform_id IS NOT NULL ORDER BY platform_id");
    expect(rows.map((r) => [r.platform_id, r.invoice_number, r.bundle_id])).toEqual([["dec_1", null, "vf_1"], ["dec_2", null, null], ["vf_1", "2026-0007", null]]);
    expect(JSON.stringify(rows)).not.toMatch(/NL00FAKE|person\.example|90000001/);
    // A declaration inside a bundled invoice is counted through the bundle, not twice.
    const monitor = await (await import("@/lib/services/ar")).zzpMonitor();
    expect(monitor.invoices.map((i: any) => i.platform_id).filter(Boolean).sort()).toEqual(["dec_2", "vf_1"]);
  });

  it("changes nothing when run again", async () => {
    const count = await n("SELECT COUNT(*) AS n FROM ar_invoices");
    const entries = await n("SELECT COUNT(*) AS n FROM journal_entries");
    const r = await platform.syncPlatform(CLERK);
    expect(r.service!.created).toBe(0);
    expect(await n("SELECT COUNT(*) AS n FROM ar_invoices")).toBe(count);
    expect(await n("SELECT COUNT(*) AS n FROM journal_entries")).toBe(entries);
  });

  it("picks up a new invoice and a payment registered on the platform", async () => {
    fake.serviceInvoices.push({ id: "sf_0300", number: "CS2026-1300", employer_id: "emp_anker", issue_date: "2026-12-10T09:00:00.000Z", hours: 8, net_cents: 20000, vat_cents: 4200,
      paid_at: null, paid_registered_by: null, bank_reference: null, updated_at: "" });
    fake.touch(fake.serviceInvoices[fake.serviceInvoices.length - 1]);
    const paid = fake.serviceInvoices.find((i) => i.number === "CS2026-1002")!;
    paid.paid_at = "2026-12-11"; paid.paid_registered_by = "admin"; fake.touch(paid);
    const r = await platform.syncPlatform(null);
    expect(r.service!.created).toBe(1);
    expect(await invoice("CS2026-1300")).toMatchObject({ gross_cents: 24200, paid_at: null });
    expect(await invoice("CS2026-1002")).toMatchObject({ paid_at: "2026-12-11", paid_source: "PLATFORM", platform_paid_by: "admin" });
  });

  it("links an invoice that came in earlier through the CSV import instead of duplicating it", async () => {
    await db.run("UPDATE ar_invoices SET platform_id = NULL WHERE invoice_number = 'CS2026-1003'");
    fake.touch(fake.serviceInvoices.find((i) => i.number === "CS2026-1003")!);
    await platform.syncPlatform(null);
    expect(await n("SELECT COUNT(*) AS n FROM ar_invoices WHERE invoice_number = 'CS2026-1003'")).toBe(1);
    expect((await invoice("CS2026-1003")).platform_id).toBe("sf_0003");
  });

  it("does not change the booked amount of an issued invoice, and flags the difference", async () => {
    const changed = fake.serviceInvoices.find((i) => i.number === "CS2026-1004")!;
    const original = changed.net_cents;
    changed.net_cents += 1000; fake.touch(changed);
    const r = await platform.syncPlatform(null);
    expect(r.service!.flagged).toBe(1);
    expect((await invoice("CS2026-1004")).net_cents).toBe(original);
    expect(await n("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'PLATFORM_INVOICE_AMOUNT_DIFFERS'")).toBe(1);
    changed.net_cents = original; fake.touch(changed);
  });

  it("keeps its place and reports the error when the platform is down, then catches up", async () => {
    const mark = (await db.get<any>("SELECT updated_since FROM integration_sync WHERE resource = 'service-invoices'")).updated_since;
    fake.failNext(10);
    const r = await platform.syncPlatform(null);
    expect(r.error).toBeTruthy();
    const state = await db.get<any>("SELECT * FROM integration_sync WHERE resource = 'service-invoices'");
    expect(state.updated_since).toBe(mark);
    expect(state.last_error).toBeTruthy();
    fake.failNext(0);
    expect((await platform.syncPlatform(null)).error).toBeUndefined();
    expect((await platform.syncStatus()).late).toBe(false);
  });

  it("stores nothing from an answer that breaks the agreed format", async () => {
    const count = await n("SELECT COUNT(*) AS n FROM ar_invoices");
    fake.touch(fake.serviceInvoices[10]);
    fake.breakContract = true;
    const r = await platform.syncPlatform(null);
    fake.breakContract = false;
    expect(r.error).toMatch(/agreed format/);
    expect(await n("SELECT COUNT(*) AS n FROM ar_invoices")).toBe(count);
  });

  it("refuses a wrong key without leaking it, and a role that may not import", async () => {
    useKey("cin_test_wrong");
    const r = await platform.syncPlatform(null);
    expect(r.error).toBeTruthy();
    expect(JSON.stringify(await db.all("SELECT * FROM integration_sync")) + JSON.stringify(await db.all("SELECT detail FROM audit_log"))).not.toContain("cin_test_");
    useKey(fake.writeKey);
    await expect(platform.syncPlatform(BUDGET)).rejects.toThrow(/cannot/);
  });

  it("does not run twice at the same time", async () => {
    const [a, b] = await Promise.all([platform.syncPlatform(null), platform.syncPlatform(null)]);
    expect([a.ran, b.ran].sort()).toEqual([false, true]);
  });
});

describe("reporting payments to the platform", () => {
  const posts = () => fake.calls.filter((c) => c.method === "POST");

  it("holds a payment matched by the machine until a person releases it", async () => {
    await bank.importCamt(statement("ST-1", gross("CS2026-1005"), "Factuur CS2026-1005"), "st1.xml", MANAGER);
    expect((await invoice("CS2026-1005")).paid_source).toBe("BANK");
    expect(await report("CS2026-1005")).toMatchObject({ status: "AWAITING_RELEASE", amount_cents: gross("CS2026-1005") });
    expect(await wb.sendWritebacks()).toMatchObject({ sent: 0 });
    expect(posts()).toHaveLength(0);
    expect(fake.serviceInvoices.find((i) => i.number === "CS2026-1005")!.paid_at).toBeNull();
  });

  it("lets only finance release it, then reports it once", async () => {
    const id = (await report("CS2026-1005")).id;
    await expect(wb.releaseWriteback(id, CLERK)).rejects.toThrow(/cannot/);
    await wb.releaseWriteback(id, MANAGER);
    expect(await wb.sendWritebacks()).toMatchObject({ sent: 1 });
    const onPlatform = fake.serviceInvoices.find((i) => i.number === "CS2026-1005")!;
    expect(onPlatform).toMatchObject({ paid_at: "2026-12-14", paid_registered_by: "ERP" });
    expect(onPlatform.bank_reference).toBe((await report("CS2026-1005")).bank_reference);
    expect(await report("CS2026-1005")).toMatchObject({ status: "SENT", released_by: MANAGER });
    expect((await invoice("CS2026-1005")).platform_paid_by).toBe("ERP");
    // Nothing left to send; a second run posts nothing.
    await wb.sendWritebacks();
    expect(posts()).toHaveLength(1);
  });

  it("changes nothing on the platform when the same report is sent again", async () => {
    await db.run("UPDATE payment_writebacks SET status = 'PENDING', next_attempt_at = '2000-01-01T00:00:00.000Z' WHERE invoice_number = 'CS2026-1005'");
    const before = { ...fake.serviceInvoices.find((i) => i.number === "CS2026-1005")! };
    expect(await wb.sendWritebacks()).toMatchObject({ sent: 1 });
    expect(fake.serviceInvoices.find((i) => i.number === "CS2026-1005")).toEqual(before);
  });

  it("reports a match confirmed by a person without a second step", async () => {
    await bank.importCamt(statement("ST-2", gross("CS2026-1006"), "betaling november"), "st2.xml", MANAGER);
    const t = (await db.get<any>("SELECT t.id FROM bank_transactions t JOIN bank_statements s ON s.id = t.statement_id WHERE s.statement_id = 'ST-2'")).id;
    expect(await report("CS2026-1006")).toBeUndefined();
    await bank.manualMatch(t, "AR_INVOICE", (await invoice("CS2026-1006")).id, MANAGER);
    expect(await report("CS2026-1006")).toMatchObject({ status: "PENDING", released_by: MANAGER });
    expect(await wb.sendWritebacks()).toMatchObject({ sent: 1 });
  });

  it("does not report a partial payment", async () => {
    await bank.importCamt(statement("ST-3", gross("CS2026-1007") - 500, "deel"), "st3.xml", MANAGER);
    const t = (await db.get<any>("SELECT t.id FROM bank_transactions t JOIN bank_statements s ON s.id = t.statement_id WHERE s.statement_id = 'ST-3'")).id;
    await bank.manualMatch(t, "AR_INVOICE", (await invoice("CS2026-1007")).id, MANAGER);
    expect(await report("CS2026-1007")).toMatchObject({ status: "NOT_SENT", last_code: "AMOUNT_DIFFERS" });
    const before = posts().length;
    await wb.sendWritebacks();
    expect(posts()).toHaveLength(before);
  });

  it("stops when the platform already has the invoice paid with another reference", async () => {
    const p = fake.serviceInvoices.find((i) => i.number === "CS2026-1008")!;
    await bank.importCamt(statement("ST-4", gross("CS2026-1008"), "Factuur CS2026-1008"), "st4.xml", MANAGER);
    p.paid_at = "2026-12-12"; p.paid_registered_by = "admin"; p.bank_reference = null;
    await wb.releaseWriteback((await report("CS2026-1008")).id, MANAGER);
    expect(await wb.sendWritebacks()).toMatchObject({ refused: 1 });
    expect(await report("CS2026-1008")).toMatchObject({ status: "REFUSED", last_code: "ALREADY_PAID" });
    expect(p.paid_registered_by).toBe("admin");
  });

  it("stops when the platform holds another amount", async () => {
    const p = fake.serviceInvoices.find((i) => i.number === "CS2026-1009")!;
    await bank.importCamt(statement("ST-5", gross("CS2026-1009"), "Factuur CS2026-1009"), "st5.xml", MANAGER);
    p.net_cents += 100;
    await wb.releaseWriteback((await report("CS2026-1009")).id, MANAGER);
    expect(await wb.sendWritebacks()).toMatchObject({ refused: 1 });
    expect(await report("CS2026-1009")).toMatchObject({ status: "REFUSED", last_code: "AMOUNT_MISMATCH" });
    expect(p.paid_at).toBeNull();
  });

  it("tries again later when the platform is down or busy, and gives up after ten attempts", async () => {
    await bank.importCamt(statement("ST-6", gross("CS2026-1011"), "Factuur CS2026-1011", "THUISZORG HET ANKER"), "st6.xml", MANAGER);
    const id = (await report("CS2026-1011")).id;
    await wb.releaseWriteback(id, MANAGER);
    fake.failNext(1, 429);
    expect(await wb.sendWritebacks()).toMatchObject({ failed: 1 });
    let r = await report("CS2026-1011");
    expect(r).toMatchObject({ status: "PENDING", attempts: 1, last_code: "RATE_LIMITED" });
    // The platform asked for two minutes: not before.
    expect(new Date(r.next_attempt_at).getTime() - Date.now()).toBeGreaterThan(100_000);
    expect(await wb.sendWritebacks()).toMatchObject({ sent: 0, failed: 0 });
    fake.failNext(20);
    for (let i = 0; i < 12; i++) { await makeDue(); await wb.sendWritebacks(); }
    r = await report("CS2026-1011");
    expect(r).toMatchObject({ status: "STOPPED", attempts: wb.MAX_ATTEMPTS });
    fake.failNext(0);
    await expect(wb.retryWriteback(id, CLERK)).rejects.toThrow(/cannot/);
    await wb.retryWriteback(id, MANAGER);
    expect(await wb.sendWritebacks()).toMatchObject({ sent: 1 });
    expect(fake.serviceInvoices.find((i) => i.number === "CS2026-1011")!.paid_registered_by).toBe("ERP");
  });

  it("cannot write with a read-only key, and keeps trying until the key is fixed", async () => {
    await bank.importCamt(statement("ST-7", gross("CS2026-1013"), "Factuur CS2026-1013"), "st7.xml", MANAGER);
    await wb.releaseWriteback((await report("CS2026-1013")).id, MANAGER);
    useKey(fake.readKey);
    expect(await wb.sendWritebacks()).toMatchObject({ failed: 1 });
    expect(await report("CS2026-1013")).toMatchObject({ status: "PENDING", last_code: "FORBIDDEN" });
    expect(fake.serviceInvoices.find((i) => i.number === "CS2026-1013")!.paid_at).toBeNull();
    useKey(fake.writeKey);
    await makeDue();
    expect(await wb.sendWritebacks()).toMatchObject({ sent: 1 });
  });

  it("sends nothing when the bank line is no longer booked against the invoice", async () => {
    await bank.importCamt(statement("ST-8", gross("CS2026-1015"), "Factuur CS2026-1015"), "st8.xml", MANAGER);
    const r = await report("CS2026-1015");
    await wb.releaseWriteback(r.id, MANAGER);
    await db.run("UPDATE bank_transactions SET status = 'IGNORED' WHERE id = ?", r.bank_transaction_id);
    const before = posts().length;
    expect(await wb.sendWritebacks()).toMatchObject({ held: 1 });
    expect(posts()).toHaveLength(before);
    expect(await report("CS2026-1015")).toMatchObject({ status: "NOT_SENT", last_code: "NOT_VALID" });
  });

  it("reports nothing for an invoice that did not come from the platform's API", async () => {
    const csv = await db.get<any>("SELECT id, invoice_number, gross_cents FROM ar_invoices WHERE platform_id IS NULL AND paid_at IS NULL LIMIT 1");
    await bank.importCamt(statement("ST-9", csv.gross_cents, "x"), "st9.xml", MANAGER);
    const t = (await db.get<any>("SELECT t.id, t.status FROM bank_transactions t JOIN bank_statements s ON s.id = t.statement_id WHERE s.statement_id = 'ST-9'"));
    if (t.status !== "MATCHED") await bank.manualMatch(t.id, "AR_INVOICE", csv.id, MANAGER);
    expect(await report(csv.invoice_number)).toBeUndefined();
  });

  it("never writes anything about a professional's invoice", async () => {
    // By construction: a report line must point to one of CaredIn's own invoices.
    const zzp = await db.get<any>("SELECT id FROM zzp_invoices LIMIT 1");
    const t = await db.get<any>("SELECT id FROM bank_transactions LIMIT 1");
    await expect(db.run(`INSERT INTO payment_writebacks (id, ar_invoice_id, bank_transaction_id, invoice_number, paid_at, amount_cents, bank_reference, status, created_at)
      VALUES ('wb_x', ?, ?, '2026-0007', '2026-12-14', 1, 'x', 'PENDING', '2026-12-14')`, zzp.id, t.id)).rejects.toThrow();
    // By observation: every write of this whole run went to a service invoice's payment.
    const writes = fake.calls.filter((c) => c.method !== "GET");
    expect(writes.length).toBeGreaterThan(5);
    for (const c of writes) expect(c.path).toMatch(/^\/api\/v1\/finance\/service-invoices\/CS2026-\d{4}\/payment$/);
    // And the client offers one write only.
    const client = await import("@/lib/integrations/caredin/client");
    expect(Object.keys(client).filter((k) => /report|pay|write|post|delete|update|create/i.test(k))).toEqual(["reportServiceInvoicePayment"]);
  });
});
