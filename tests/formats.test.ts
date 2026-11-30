import { describe, it, expect } from "vitest";
import fs from "node:fs";
import { parseUbl } from "@/lib/domain/ubl";
import { parseCamt053 } from "@/lib/domain/camt";
import { buildPain001, sepaText } from "@/lib/domain/sepa";
import { buildCamt053 } from "@/lib/demo/builders";

describe("UBL", () => {
  it("reads the sample Peppol invoice", () => {
    const inv = parseUbl(fs.readFileSync("samples/vandijk-overrun.xml", "utf8"));
    expect(inv.supplierName).toBe("Van Dijk Software");
    expect(inv.supplierKvk).toBe("85566778");
    expect(inv.netCents).toBe(256_000);
    expect(inv.vatCents).toBe(53_760);
    expect(inv.grossCents).toBe(309_760);
    expect(inv.lines).toHaveLength(2);
    expect(inv.orderReference).toBe("PO-2026-0011");
  });
  it("reads reverse charge from a foreign supplier", () => {
    const inv = parseUbl(fs.readFileSync("samples/checkly-new-supplier.xml", "utf8"));
    expect(inv.supplierCountry).toBe("DE");
    expect(inv.vatCents).toBe(0);
    expect(inv.lines[0].vatCategory).toBe("AE");
  });
});

describe("CAMT.053", () => {
  it("round-trips debits, credits and references", () => {
    const xml = buildCamt053({
      id: "S1", iban: "NL79INGB1113734071", from: "2026-11-01", to: "2026-11-02", openingCents: 100_000,
      entries: [
        { date: "2026-11-01", amountCents: -12_100, name: "Supplier", iban: "NL35ABNA1151645428", remittance: "Factuur 42", endToEndId: "PR-1-001" },
        { date: "2026-11-02", amountCents: 36_300, name: "Zorggroep", remittance: "CS2026-0101" },
      ],
    });
    const [st] = parseCamt053(xml);
    expect(st.openingCents).toBe(100_000);
    expect(st.closingCents).toBe(124_200);
    expect(st.entries[0]).toMatchObject({ amountCents: -12_100, endToEndId: "PR-1-001", counterpartyIban: "NL35ABNA1151645428" });
    expect(st.entries[1]).toMatchObject({ amountCents: 36_300, endToEndId: null, remittance: "CS2026-0101" });
  });
});

describe("SEPA pain.001", () => {
  it("writes control sums and cleans text", () => {
    const xml = buildPain001({
      messageId: "PR-1", createdAt: "2026-11-30T10:00:00Z", executionDate: "2026-12-01",
      debtor: { name: "CaredIn B.V.", iban: "NL79INGB1113734071", bic: "INGBNL2A" },
      payments: [
        { endToEndId: "PR-1-001", amountCents: 12_100, creditorName: "Café & Co", creditorIban: "NL35 ABNA 0417 1643 00", remittance: "Factuur 1" },
        { endToEndId: "PR-1-002", amountCents: 900, creditorName: "B", creditorIban: "NL35ABNA1151645428", remittance: "Factuur 2" },
      ],
    });
    expect(xml).toContain("<NbOfTxs>2</NbOfTxs>");
    expect(xml).toContain("<CtrlSum>130.00</CtrlSum>");
    expect(xml).toContain("<Nm>Cafe Co</Nm>");
    expect(sepaText("Zoë <test>", 70)).toBe("Zoe test");
  });
});
