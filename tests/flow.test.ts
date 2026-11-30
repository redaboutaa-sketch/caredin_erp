import { describe, it, expect, beforeAll } from "vitest";

process.env.ERP_DB_PATH = ":memory:";

describe("end-to-end demo flow", () => {
  let m: any;
  beforeAll(async () => {
    const { ensureSeeded } = await import("@/lib/bootstrap");
    ensureSeeded();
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

  it("seeds invoices in every state", () => {
    const counts = Object.fromEntries(m.db.all("SELECT status, COUNT(*) AS n FROM ap_invoices GROUP BY status").map((r: any) => [r.status, r.n]));
    expect(counts.PAID).toBeGreaterThan(10);
    expect(counts.EXCEPTION).toBeGreaterThanOrEqual(4);
    expect(counts.PENDING_APPROVAL).toBeGreaterThanOrEqual(3);
  });

  it("explains each exception", () => {
    const reasons = m.ap.listInvoices("EXCEPTION").map((i: any) => JSON.parse(i.checks_json).filter((c: any) => c.status === "FAIL").map((c: any) => c.id).join(","));
    expect(reasons.join("|")).toMatch(/duplicate/);
    expect(reasons.join("|")).toMatch(/iban/);
    expect(reasons.join("|")).toMatch(/vendor/);
    expect(reasons.join("|")).toMatch(/match/);
  });

  it("keeps the ledger balanced", () => {
    const tb = m.ledger.trialBalance("2000-01-01", "2100-01-01");
    const d = tb.reduce((s: number, r: any) => s + r.debit, 0);
    const c = tb.reduce((s: number, r: any) => s + r.credit, 0);
    expect(d).toBe(c);
  });

  it("reconciles most bank lines automatically", () => {
    const txs = m.bank.transactions();
    const matched = txs.filter((t: any) => t.status === "MATCHED").length;
    expect(matched / txs.length).toBeGreaterThan(0.8);
    expect(txs.some((t: any) => t.status === "SUGGESTED")).toBe(true);
    expect(txs.some((t: any) => t.status === "UNMATCHED")).toBe(true);
  });

  it("releases the fraud hold only after a second person verifies the IBAN", () => {
    expect(() => m.md.verifyVendorIban("v_groei", "u_clerk")).toThrow(/Segregation/);
    m.md.verifyVendorIban("v_groei", "u_fin");
    const gr = m.ap.listInvoices().find((i: any) => i.invoice_number === "GB-24188");
    expect(gr.status).toBe("PENDING_APPROVAL");
  });

  it("runs the approval chain with segregation of duties", () => {
    const mj = m.ap.listInvoices().find((i: any) => i.invoice_number === "2026/0457");
    expect(() => m.ap.approveInvoice(mj.id, "u_clerk", null)).toThrow();
    m.ap.approveInvoice(mj.id, "u_fin", null);
    m.ap.approveInvoice(mj.id, "u_owner", "OK");
    expect(m.ap.invoiceDetail(mj.id).invoice.status).toBe("APPROVED");
  });

  it("pays through a SEPA file and closes it with the bank statement", async () => {
    const proposal = m.pay.paymentProposal(m.db.today(), 60);
    expect(proposal.selected.length).toBeGreaterThan(0);
    const runId = m.pay.createPaymentRun(proposal.selected.map((i: any) => i.id), m.db.today(), "u_fin");
    expect(m.pay.paymentRunXml(runId).xml).toContain("pain.001.001.03");
    const { simulateBankStatement } = await import("@/lib/demo/simulate");
    simulateBankStatement("u_fin");
    expect(m.db.get("SELECT status FROM payment_runs WHERE id = ?", runId).status).toBe("RECONCILED");
  });

  it("never approves a new supplier's first invoice without a person", () => {
    const vid = m.md.createVendor({ name: "Nieuwe Leverancier", country: "NL", kvk: null, vatNumber: null, iban: null, paymentMethod: "CARD", termsDays: 14, gl: "4700", costCenter: "OPS", poRequired: false }, "u_clerk");
    const id = m.ap.ingestInvoice({
      supplierName: "Nieuwe Leverancier", supplierCountry: "NL", supplierVat: null, supplierKvk: null, supplierIban: null, invoiceNumber: "NL-1",
      invoiceDate: m.db.today(), dueDate: null, currency: "EUR", netCents: 5000, vatCents: 1050, grossCents: 6050, orderReference: null,
      lines: [{ description: "Test", quantity: 1, netCents: 5000, vatPercent: 21, vatCategory: "S" }],
    }, { source: "MANUAL", enteredBy: "u_clerk" });
    const d = m.ap.invoiceDetail(id);
    expect(d.invoice.vendor_id).toBe(vid);
    expect(d.invoice.status).toBe("PENDING_APPROVAL");
  });

  it("produces dashboard figures and a VAT return", () => {
    const k = m.kpi.dashboard();
    expect(k.touchlessRate).toBeGreaterThan(40);
    const v = m.ledger.vatReturnFor("2000-01-01", "2100-01-01");
    expect(v.boxes.find((b: any) => b.box === "4a").vatCents).toBeGreaterThan(0);
    expect(v.boxes.find((b: any) => b.box === "1a").vatCents).toBeGreaterThan(0);
  });
});
