import { describe, it, expect, beforeAll } from "vitest";

process.env.ERP_DB_PATH = ":memory:";

describe("end-to-end demo flow", () => {
  let m: any;
  beforeAll(async () => {
    const { ensureSeeded } = await import("@/lib/bootstrap");
    await ensureSeeded();
    m = {
      db: await import("@/lib/db"),
      ap: await import("@/lib/services/ap"),
      pay: await import("@/lib/services/payments"),
      bank: await import("@/lib/services/bank"),
      ar: await import("@/lib/services/ar"),
      md: await import("@/lib/services/masterdata"),
      ledger: await import("@/lib/services/ledger"),
      kpi: await import("@/lib/services/kpi"),
    };
  });

  it("seeds invoices in every state", async () => {
    const counts = Object.fromEntries((await m.db.all("SELECT status, COUNT(*) AS n FROM ap_invoices GROUP BY status")).map((r: any) => [r.status, r.n]));
    expect(counts.PAID).toBeGreaterThan(10);
    expect(counts.EXCEPTION).toBeGreaterThanOrEqual(4);
    expect(counts.PENDING_APPROVAL).toBeGreaterThanOrEqual(3);
  });

  it("explains each exception", async () => {
    const reasons = (await m.ap.listInvoices("EXCEPTION")).map((i: any) => JSON.parse(i.checks_json).filter((c: any) => c.status === "FAIL").map((c: any) => c.id).join(","));
    expect(reasons.join("|")).toMatch(/duplicate/);
    expect(reasons.join("|")).toMatch(/iban/);
    expect(reasons.join("|")).toMatch(/vendor/);
    expect(reasons.join("|")).toMatch(/match/);
  });

  it("keeps the ledger balanced", async () => {
    const tb = await m.ledger.trialBalance("2000-01-01", "2100-01-01");
    const d = tb.reduce((s: number, r: any) => s + r.debit, 0);
    const c = tb.reduce((s: number, r: any) => s + r.credit, 0);
    expect(d).toBe(c);
  });

  it("reconciles most bank lines automatically", async () => {
    const txs = await m.bank.transactions();
    const matched = txs.filter((t: any) => t.status === "MATCHED").length;
    expect(matched / txs.length).toBeGreaterThan(0.8);
    expect(txs.some((t: any) => t.status === "SUGGESTED")).toBe(true);
    expect(txs.some((t: any) => t.status === "UNMATCHED")).toBe(true);
  });

  it("releases the fraud hold only after a second person verifies the IBAN", async () => {
    await expect(m.md.verifyVendorIban("v_groei", "u_clerk")).rejects.toThrow(/Segregation/);
    await m.md.verifyVendorIban("v_groei", "u_fin");
    const gr = (await m.ap.listInvoices()).find((i: any) => i.invoice_number === "GB-24188");
    expect(gr.status).toBe("PENDING_APPROVAL");
  });

  it("runs the approval chain with segregation of duties", async () => {
    const mj = (await m.ap.listInvoices()).find((i: any) => i.invoice_number === "2026/0457");
    await expect(m.ap.approveInvoice(mj.id, "u_clerk", null)).rejects.toThrow();
    await m.ap.approveInvoice(mj.id, "u_fin", null);
    await m.ap.approveInvoice(mj.id, "u_owner", "OK");
    expect((await m.ap.invoiceDetail(mj.id)).invoice.status).toBe("APPROVED");
  });

  it("pays through a SEPA file and closes it with the bank statement", async () => {
    const proposal = await m.pay.paymentProposal(m.db.today(), 60);
    expect(proposal.selected.length).toBeGreaterThan(0);
    const runId = await m.pay.createPaymentRun(proposal.selected.map((i: any) => i.id), m.db.today(), "u_fin");
    expect((await m.pay.paymentRunXml(runId)).xml).toContain("pain.001.001.03");
    const { simulateBankStatement } = await import("@/lib/demo/simulate");
    await simulateBankStatement("u_fin");
    expect((await m.db.get("SELECT status FROM payment_runs WHERE id = ?", runId)).status).toBe("RECONCILED");
  });

  it("never approves a new supplier's first invoice without a person", async () => {
    const vid = await m.md.createVendor({ name: "Nieuwe Leverancier", country: "NL", kvk: null, vatNumber: null, iban: null, paymentMethod: "CARD", termsDays: 14, gl: "4700", costCenter: "OPS", poRequired: false }, "u_clerk");
    const id = await m.ap.ingestInvoice({
      supplierName: "Nieuwe Leverancier", supplierCountry: "NL", supplierVat: null, supplierKvk: null, supplierIban: null, invoiceNumber: "NL-1",
      invoiceDate: m.db.today(), dueDate: null, currency: "EUR", netCents: 5000, vatCents: 1050, grossCents: 6050, orderReference: null,
      lines: [{ description: "Test", quantity: 1, netCents: 5000, vatPercent: 21, vatCategory: "S" }],
    }, { source: "MANUAL", enteredBy: "u_clerk" });
    const d = await m.ap.invoiceDetail(id);
    expect(d.invoice.vendor_id).toBe(vid);
    expect(d.invoice.status).toBe("PENDING_APPROVAL");
  });

  it("produces dashboard figures and a VAT return", async () => {
    const k = await m.kpi.dashboard();
    expect(k.touchlessRate).toBeGreaterThan(40);
    const v = await m.ledger.vatReturnFor("2000-01-01", "2100-01-01");
    expect(v.boxes.find((b: any) => b.box === "4a").vatCents).toBeGreaterThan(0);
    expect(v.boxes.find((b: any) => b.box === "1a").vatCents).toBeGreaterThan(0);
  });
});


describe("database layer", () => {
  it("closes every table to the hosted web API with row-level security", async () => {
    const { all } = await import("@/lib/db");
    const open = await all("SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind = 'r' AND NOT c.relrowsecurity");
    expect(open).toEqual([]);
    expect(await all("SELECT policyname FROM pg_policies WHERE schemaname = 'public'")).toEqual([]);
  });
  it("numbers placeholders and leaves quoted question marks alone", async () => {
    const { toNumbered } = await import("@/lib/db");
    expect(toNumbered("SELECT * FROM t WHERE a = ? AND b = '?' AND c = ?")).toBe("SELECT * FROM t WHERE a = $1 AND b = '?' AND c = $2");
  });

  it("applies each migration once", async () => {
    const { migrate, migrationFiles } = await import("@/lib/migrate");
    const { all } = await import("@/lib/db");
    expect(await migrate()).toEqual([]);
    expect((await all("SELECT name FROM schema_migrations ORDER BY name")).map((r: any) => r.name)).toEqual(migrationFiles());
  });

  it("rolls back a failed transaction, and only the failed inner step of a nested one", async () => {
    const { tx, run, get } = await import("@/lib/db");
    const value = async (key: string) => (await get("SELECT value FROM settings WHERE key = ?", key))?.value;
    await expect(tx(async () => {
      await run("INSERT INTO settings (key, value) VALUES ('t_outer', '1')");
      throw new Error("stop");
    })).rejects.toThrow("stop");
    expect(await value("t_outer")).toBeUndefined();

    await tx(async () => {
      await run("INSERT INTO settings (key, value) VALUES ('t_kept', '1')");
      await expect(tx(async () => {
        await run("INSERT INTO settings (key, value) VALUES ('t_inner', '1')");
        await run("INSERT INTO settings (key, value) VALUES ('t_kept', 'duplicate key')");
      })).rejects.toThrow();
    });
    expect(await value("t_kept")).toBe("1");
    expect(await value("t_inner")).toBeUndefined();
  });

  it("reads amounts and counts as numbers", async () => {
    const { get } = await import("@/lib/db");
    const row = await get("SELECT COUNT(*) AS n, SUM(gross_cents) AS total FROM ap_invoices");
    expect(typeof row.n).toBe("number");
    expect(typeof row.total).toBe("number");
  });
});
