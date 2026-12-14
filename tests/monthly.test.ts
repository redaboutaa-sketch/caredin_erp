import { describe, it, expect } from "vitest";
import { parseUbl } from "@/lib/domain/ubl";
import { checkMonthlyInvoice } from "@/lib/domain/institutionCheck";
import { demoMonthlyInvoice, demoInstitutionContext, monthlyInvoiceUbl, demoDeclarations } from "@/lib/demo/monthly";

const T = "2026-12-14";

describe("monthly UBL invoice", () => {
  it("has one header and one line per approved day, in last month", () => {
    const inv = demoMonthlyInvoice(T, "clean");
    const p = parseUbl(monthlyInvoiceUbl(inv));
    expect(p.lines).toHaveLength(demoDeclarations(T).length);
    expect(p.periodStart).toBe("2026-11-01");
    expect(p.periodEnd).toBe("2026-11-30");
    expect(p.orderReference).toBe("PO-LINDE-2026-118");
    expect(p.exemptionReason).toMatch(/art\. 11/);
    expect(p.lines[0]).toMatchObject({ unitCode: "HUR", itemId: expect.stringMatching(/^SH-/), periodStart: expect.stringMatching(/^2026-11-/) });
    expect(p.netCents).toBe(p.lines.reduce((s, l) => s + l.netCents, 0));
  });
  it("passes every check for a clean month", () => {
    const p = parseUbl(monthlyInvoiceUbl(demoMonthlyInvoice(T, "clean")));
    const r = checkMonthlyInvoice(p, demoInstitutionContext(T));
    expect(r.header.filter((h) => h.status !== "PASS")).toEqual([]);
    expect(r.decision).toBe("READY");
    expect(r.disputedCents).toBe(0);
  });
  it("blocks extra hours and a shift that was never approved", () => {
    const p = parseUbl(monthlyInvoiceUbl(demoMonthlyInvoice(T, "discrepancy")));
    const r = checkMonthlyInvoice(p, demoInstitutionContext(T));
    expect(r.decision).toBe("BLOCKED");
    const failed = r.lines.filter((l) => l.status === "FAIL").map((l) => l.message);
    expect(failed).toHaveLength(2);
    expect(failed.join("|")).toMatch(/8,5|8\.5/);
    expect(failed.join("|")).toMatch(/No approved shift/);
  });
});
