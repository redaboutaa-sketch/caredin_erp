// Dutch VAT (BTW) codes used for purchases and sales, with the box of the
// "aangifte omzetbelasting" each one feeds.

export type VatCode = "NL21" | "NL9" | "NL0" | "EU_RC" | "NONEU_RC" | "EXEMPT";

export interface VatCodeInfo {
  code: VatCode;
  label: string;
  rate: number; // percent charged on the invoice itself
  selfAssessRate: number; // percent self-assessed under reverse charge
  dueBox: string | null; // box for VAT due (sales or reverse charge)
  deductibleBox: string | null; // box for input VAT
}

export const VAT_CODES: Record<VatCode, VatCodeInfo> = {
  NL21: { code: "NL21", label: "21% NL", rate: 21, selfAssessRate: 0, dueBox: "1a", deductibleBox: "5b" },
  NL9: { code: "NL9", label: "9% NL", rate: 9, selfAssessRate: 0, dueBox: "1b", deductibleBox: "5b" },
  NL0: { code: "NL0", label: "0% NL", rate: 0, selfAssessRate: 0, dueBox: "1e", deductibleBox: null },
  EU_RC: { code: "EU_RC", label: "Reverse charge EU", rate: 0, selfAssessRate: 21, dueBox: "4b", deductibleBox: "5b" },
  NONEU_RC: { code: "NONEU_RC", label: "Reverse charge non-EU", rate: 0, selfAssessRate: 21, dueBox: "4a", deductibleBox: "5b" },
  EXEMPT: { code: "EXEMPT", label: "Exempt", rate: 0, selfAssessRate: 0, dueBox: null, deductibleBox: null },
};

export const EU_COUNTRIES = new Set([
  "AT", "BE", "BG", "CY", "CZ", "DE", "DK", "EE", "ES", "FI", "FR", "GR", "HR", "HU", "IE", "IT",
  "LT", "LU", "LV", "MT", "NL", "PL", "PT", "RO", "SE", "SI", "SK",
]);

/** Suggested VAT code for a purchase line, from the supplier's country and the rate on the invoice. */
export function suggestPurchaseVatCode(vendorCountry: string, ratePercent: number | null): VatCode {
  const country = vendorCountry.toUpperCase();
  if (country !== "NL") return EU_COUNTRIES.has(country) ? "EU_RC" : "NONEU_RC";
  if (ratePercent === null) return "NL21";
  if (Math.abs(ratePercent - 21) < 0.5) return "NL21";
  if (Math.abs(ratePercent - 9) < 0.5) return "NL9";
  return "NL0";
}

/** VAT charged on the invoice for a net amount. */
export function vatOnInvoice(netCents: number, code: VatCode): number {
  return Math.round((netCents * VAT_CODES[code].rate) / 100);
}

/** VAT the buyer self-assesses (reverse charge). */
export function selfAssessedVat(netCents: number, code: VatCode): number {
  return Math.round((netCents * VAT_CODES[code].selfAssessRate) / 100);
}

/** Maps a UBL tax category (UNCL5305) to a VAT code. */
export function vatCodeFromUbl(category: string | undefined, percent: number, vendorCountry: string): VatCode {
  switch ((category ?? "").toUpperCase()) {
    case "AE":
    case "K":
    case "G":
      return EU_COUNTRIES.has(vendorCountry.toUpperCase()) ? "EU_RC" : "NONEU_RC";
    case "E":
      return "EXEMPT";
    case "Z":
      return "NL0";
    default:
      return suggestPurchaseVatCode(vendorCountry, percent);
  }
}
