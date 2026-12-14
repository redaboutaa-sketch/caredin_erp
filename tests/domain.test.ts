import { describe, it, expect } from "vitest";
import { toCents, addDays } from "@/lib/domain/money";
import { isValidIban } from "@/lib/domain/iban";
import { findDuplicate } from "@/lib/domain/duplicates";
import { matchInvoiceToPo, type PoForMatch } from "@/lib/domain/matching";
import { runChecks } from "@/lib/domain/checks";
import { requiredApprovals, canApprove } from "@/lib/domain/approval";
import { suggestPurchaseVatCode } from "@/lib/domain/vat";
import { postApInvoice, postArInvoice, isBalanced } from "@/lib/domain/posting";
import { vatReturn } from "@/lib/domain/vatReturn";
import { nextDunningAction, dunningPhase, collectionCostsCents } from "@/lib/domain/dunning";
import { proposePaymentRun } from "@/lib/domain/paymentRun";
import { proposeMatch } from "@/lib/domain/reconcile";

describe("money", () => {
  it("parses Dutch and English notations", () => {
    expect(toCents("1.234,56")).toBe(123456);
    expect(toCents("1,234.56")).toBe(123456);
    expect(toCents("€ 12,5")).toBe(1250);
    expect(addDays("2026-01-30", 30)).toBe("2026-03-01");
  });
});

describe("iban", () => {
  it("validates mod-97", () => {
    expect(isValidIban("NL91 ABNA 0417 1643 00")).toBe(true);
    expect(isValidIban("NL91ABNA0417164301")).toBe(false);
  });
});

describe("duplicates", () => {
  const existing = [{ id: "a", vendorId: "v1", invoiceNumber: "INV-0042", invoiceDate: "2026-11-01", grossCents: 12100 }];
  it("flags the same number with other formatting as hard duplicate", () => {
    expect(findDuplicate({ vendorId: "v1", invoiceNumber: "inv 42", invoiceDate: "2026-11-03", grossCents: 1 }, existing).level).toBe("HARD");
  });
  it("flags same amount within 7 days as suspected", () => {
    expect(findDuplicate({ vendorId: "v1", invoiceNumber: "X-9", invoiceDate: "2026-11-05", grossCents: 12100 }, existing).level).toBe("SUSPECTED");
  });
  it("ignores other suppliers", () => {
    expect(findDuplicate({ vendorId: "v2", invoiceNumber: "INV-0042", invoiceDate: "2026-11-01", grossCents: 12100 }, existing).level).toBe("NONE");
  });
});

const sub: PoForMatch = {
  id: "po", number: "CT-1", vendorId: "v", kind: "SUBSCRIPTION", amountCents: 10000, tolerancePct: 5,
  validFrom: "2026-01-01", validTo: null, status: "OPEN", consumedCents: 0,
};

describe("matching", () => {
  it("accepts a subscription invoice within tolerance", () => {
    expect(matchInvoiceToPo({ netCents: 10400, invoiceDate: "2026-11-01" }, sub, true).status).toBe("MATCHED");
  });
  it("flags a price increase above tolerance", () => {
    const r = matchInvoiceToPo({ netCents: 12000, invoiceDate: "2026-11-01" }, sub, true);
    expect(r.status).toBe("PRICE_VARIANCE");
    expect(r.variancePct).toBe(20);
  });
  it("blocks a one-off PO that is exhausted", () => {
    const po = { ...sub, kind: "ONE_OFF" as const, consumedCents: 9000 };
    expect(matchInvoiceToPo({ netCents: 5000, invoiceDate: "2026-11-01" }, po, true).status).toBe("BUDGET_EXCEEDED");
  });
  it("requires a PO unless the supplier is exempt", () => {
    expect(matchInvoiceToPo({ netCents: 1, invoiceDate: "2026-11-01" }, null, true).status).toBe("NO_PO");
    expect(matchInvoiceToPo({ netCents: 1, invoiceDate: "2026-11-01" }, null, false).status).toBe("NOT_REQUIRED");
  });
});

describe("vat", () => {
  it("applies reverse charge for foreign suppliers", () => {
    expect(suggestPurchaseVatCode("US", 0)).toBe("NONEU_RC");
    expect(suggestPurchaseVatCode("IE", 0)).toBe("EU_RC");
    expect(suggestPurchaseVatCode("NL", 21)).toBe("NL21");
  });
});

function baseInput() {
  return {
    vendor: { name: "Hosting NL", country: "NL", iban: "NL91ABNA0417164300", ibanVerified: true, paymentMethod: "TRANSFER" },
    netCents: 10000, vatCents: 2100, grossCents: 12100,
    lines: [{ netCents: 10000, vatCents: 2100, vatCode: "NL21" as const, glAccount: "4000", costCenter: "PLAT" }],
    invoiceDate: "2026-11-01", dueDate: "2026-12-01", today: "2026-11-10",
    duplicate: { level: "NONE" as const },
    match: { status: "MATCHED" as const, message: "ok" },
  };
}

describe("checks and approvals", () => {
  it("routes a clean matched small invoice touchless", () => {
    const checks = runChecks(baseInput());
    expect(checks.every((c) => c.status === "PASS")).toBe(true);
    expect(requiredApprovals(10000, checks)).toEqual([]);
  });
  it("detects wrong VAT", () => {
    const checks = runChecks({ ...baseInput(), vatCents: 900, grossCents: 10900, lines: [{ ...baseInput().lines[0], vatCents: 900 }] });
    expect(checks.find((c) => c.id === "vat")!.status).toBe("FAIL");
  });
  it("blocks an unverified IBAN change", () => {
    const input = baseInput();
    input.vendor.ibanVerified = false;
    expect(runChecks(input).find((c) => c.id === "iban")!.status).toBe("FAIL");
  });
  it("escalates by amount and warnings", () => {
    const checks = runChecks(baseInput());
    expect(requiredApprovals(200_000, checks)).toEqual(["BUDGET_OWNER"]);
    expect(requiredApprovals(500_000, checks)).toEqual(["BUDGET_OWNER", "FINANCE_MANAGER"]);
    expect(requiredApprovals(2_000_000, checks)).toEqual(["BUDGET_OWNER", "FINANCE_MANAGER", "OWNER"]);
    const warn = runChecks({ ...baseInput(), match: { status: "PRICE_VARIANCE", message: "+20%" } });
    expect(requiredApprovals(10000, warn)).toEqual(["BUDGET_OWNER", "FINANCE_MANAGER"]);
  });
  it("enforces segregation of duties and cost-center ownership", () => {
    const inv = { enteredBy: "u1", costCenter: "PLAT", required: ["BUDGET_OWNER" as const] };
    expect(canApprove({ id: "u1", role: "BUDGET_OWNER", costCenters: ["PLAT"] }, inv, []).ok).toBe(false);
    expect(canApprove({ id: "u2", role: "BUDGET_OWNER", costCenters: ["SALES"] }, inv, []).ok).toBe(false);
    expect(canApprove({ id: "u3", role: "BUDGET_OWNER", costCenters: ["GA", "PLAT"] }, inv, []).ok).toBe(true);
  });
});

describe("postings and VAT return", () => {
  it("books reverse charge and a balanced entry", () => {
    const lines = postApInvoice({ grossCents: 10000, lines: [{ netCents: 10000, vatCents: 0, vatCode: "NONEU_RC", glAccount: "4010", costCenter: "PLAT" }] });
    expect(isBalanced(lines)).toBe(true);
    const ar = postArInvoice({ netCents: 30000, vatCents: 6300, grossCents: 36300 });
    const r = vatReturn([...lines, ...ar].map((l) => ({ vatBox: l.vatBox ?? null, vatBaseCents: l.vatBaseCents ?? null, debitCents: l.debitCents, creditCents: l.creditCents, account: l.account })));
    expect(r.boxes.find((b) => b.box === "4a")!.vatCents).toBe(2100);
    expect(r.boxes.find((b) => b.box === "1a")!.vatCents).toBe(6300);
    expect(r.deductibleCents).toBe(2100);
    expect(r.payableCents).toBe(6300);
  });
});

describe("dunning", () => {
  it("follows the platform schedule", () => {
    const s = { dueDate: "2026-10-01", paidAt: null, reminderAt: null, noticeAt: null, finalNoticeAt: null };
    expect(nextDunningAction(s, "2026-10-01")).toBe(null);
    expect(nextDunningAction(s, "2026-10-02")).toBe("REMINDER");
    expect(nextDunningAction({ ...s, reminderAt: "2026-10-02" }, "2026-10-15")).toBe("NOTICE");
    expect(nextDunningAction({ ...s, reminderAt: "2026-10-02", noticeAt: "2026-10-15" }, "2026-10-29")).toBe("FINAL_NOTICE");
    expect(dunningPhase({ ...s, reminderAt: "x", noticeAt: "y", finalNoticeAt: "2026-10-29" }, "2026-11-13")).toBe("COLLECTION");
  });
  it("computes statutory collection costs", () => {
    expect(collectionCostsCents(10_000)).toBe(4_000);
    expect(collectionCostsCents(500_000)).toBe(62_500);
  });
});

describe("payment run", () => {
  it("selects due transfer invoices only", () => {
    const base = { status: "APPROVED", grossCents: 100, vendorName: "x", paymentMethod: "TRANSFER", iban: "NL91ABNA0417164300", ibanVerified: true };
    const p = proposePaymentRun([
      { ...base, id: "a", dueDate: "2026-11-20" },
      { ...base, id: "b", dueDate: "2026-12-30" },
      { ...base, id: "c", dueDate: "2026-11-20", paymentMethod: "CARD" },
    ], "2026-11-18");
    expect(p.selected.map((i) => i.id)).toEqual(["a"]);
    expect(p.excluded).toHaveLength(2);
  });
});

describe("reconciliation", () => {
  const ctx = {
    paymentItems: [{ endToEndId: "E2E-1", invoiceId: "ap1", amountCents: 12100 }],
    apOpen: [{ id: "ap2", invoiceNumber: "2026-778", grossCents: 4999, vendorName: "Cloud", vendorIban: null, vendorKeywords: ["cloudhost"] }],
    arOpen: [{ id: "ar1", invoiceNumber: "CS2026-0012", grossCents: 36300, customerName: "Zorggroep De Linde B.V." }],
    feeKeywords: ["kosten"],
  };
  it("matches payment runs by end-to-end id", () => {
    expect(proposeMatch({ amountCents: -12100, counterpartyName: "x", counterpartyIban: null, remittance: null, endToEndId: "E2E-1" }, ctx)).toMatchObject({ type: "AP_INVOICE", id: "ap1", confidence: 1 });
  });
  it("matches card payments by supplier name and amount", () => {
    expect(proposeMatch({ amountCents: -4999, counterpartyName: "CLOUDHOST INC", counterpartyIban: null, remittance: null, endToEndId: null }, ctx).id).toBe("ap2");
  });
  it("picks the closest invoice when a subscription has the same amount every month", () => {
    const c = { ...ctx, apOpen: [
      { id: "oct", invoiceNumber: "A-10", grossCents: 4999, invoiceDate: "2026-10-13", vendorName: "Cloud", vendorIban: null, vendorKeywords: ["cloudhost"] },
      { id: "nov", invoiceNumber: "A-11", grossCents: 4999, invoiceDate: "2026-11-13", vendorName: "Cloud", vendorIban: null, vendorKeywords: ["cloudhost"] },
    ] };
    const m = proposeMatch({ bookingDate: "2026-11-14", amountCents: -4999, counterpartyName: "CLOUDHOST INC", counterpartyIban: null, remittance: null, endToEndId: null }, c);
    expect(m).toMatchObject({ id: "nov", confidence: 0.95 });
  });
  it("matches customer payments on invoice number", () => {
    expect(proposeMatch({ amountCents: 36300, counterpartyName: "De Linde", counterpartyIban: null, remittance: "Factuur CS2026-0012", endToEndId: null }, ctx)).toMatchObject({ type: "AR_INVOICE", confidence: 0.99 });
  });
  it("suggests on amount and name when the reference is missing", () => {
    const m = proposeMatch({ amountCents: 36300, counterpartyName: "ZORGGROEP DE LINDE", counterpartyIban: null, remittance: "betaling", endToEndId: null }, ctx);
    expect(m.type).toBe("AR_INVOICE");
    expect(m.confidence).toBeLessThan(0.95);
  });
});
