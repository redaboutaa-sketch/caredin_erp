// Demo: a professional's month on the platform, turned into ONE monthly invoice
// (header + one line per worked day) in UBL 2.1 / Peppol BIS 3, plus the
// institution's own record of approved hours that its ERP checks it against.
// Everything here is fictitious.

import { fromCents, addDays } from "../domain/money";

export type Variant = "clean" | "discrepancy";

export interface DailyDeclaration {
  shiftId: string;
  date: string;
  start: string;
  end: string;
  hours: number;
  rateCents: number; // agreed hourly rate
  night: boolean; // +2.5% night surcharge, as on the platform
  department: string;
  status: "APPROVED";
}

export interface MonthlyInvoice {
  number: string;
  issueDate: string;
  dueDate: string;
  periodStart: string;
  periodEnd: string;
  supplier: { name: string; tradeName: string; kvk: string; iban: string; city: string };
  customer: { name: string; kvk: string; city: string };
  orderReference: string;
  buyerReference: string;
  costCenter: string;
  exemptionReason: string;
  lines: { id: string; shiftId: string; date: string; description: string; hours: number; unitPriceCents: number; netCents: number; note: string }[];
  totalCents: number;
}

export interface ApprovedShift {
  shiftId: string;
  date: string;
  hours: number;
  rateCents: number;
  night: boolean;
  costCenter: string;
}

export interface InstitutionContext {
  institution: string;
  kvk: string;
  purchaseOrders: { number: string; supplierKvk: string; remainingCents: number; costCenter: string; open: boolean }[];
  approvedShifts: ApprovedShift[];
  alreadyInvoicedShiftIds: string[];
  receivedInvoiceNumbers: string[];
  paymentTermDays: number;
}

const PROFESSIONAL = { name: "S. El Amrani", tradeName: "Zorg El Amrani", kvk: "87654321", iban: "NL31INGB1834049854", city: "Utrecht" };
const INSTITUTION = { name: "Zorggroep De Linde", kvk: "41001001", city: "Amersfoort" };
const PO = "PO-LINDE-2026-118";
const COST_CENTER = "AFD-3B";
const RATE = 4_200; // €42.00 per hour
const NIGHT_PCT = 2.5;

function previousMonth(today: string): { start: string; end: string } {
  const d = new Date(`${today.slice(0, 7)}-01T00:00:00Z`);
  const end = addDays(d.toISOString().slice(0, 10), -1);
  return { start: `${end.slice(0, 7)}-01`, end };
}

/** Shifts the professional worked last month, each approved by the institution (one declaration per day). */
export function demoDeclarations(today: string): DailyDeclaration[] {
  const { start, end } = previousMonth(today);
  const days = [2, 3, 6, 9, 10, 13, 16, 17, 20, 23, 24, 27];
  return days
    .map((day, i) => {
      const date = `${start.slice(0, 8)}${String(day).padStart(2, "0")}`;
      const night = i % 4 === 3;
      return {
        shiftId: `SH-${date.replace(/-/g, "").slice(2)}-${String(410 + i)}`,
        date,
        start: night ? "23:00" : i % 2 ? "15:00" : "07:00",
        end: night ? "07:30" : i % 2 ? "23:30" : "15:30",
        hours: 8,
        rateCents: RATE,
        night,
        department: "Verpleegafdeling 3B",
        status: "APPROVED" as const,
      };
    })
    .filter((d) => d.date <= end);
}

const lineAmount = (hours: number, priceCents: number) => Math.round(hours * priceCents);
const nightPrice = (rate: number) => Math.round(rate * (1 + NIGHT_PCT / 100));

/** What the platform issues once the professional gives akkoord on the month. */
export function demoMonthlyInvoice(today: string, variant: Variant): MonthlyInvoice {
  const { start, end } = previousMonth(today);
  const decl = demoDeclarations(today);
  const lines = decl.map((d, i) => {
    const price = d.night ? nightPrice(d.rateCents) : d.rateCents;
    // The discrepancy variant claims 30 minutes more than approved on one day.
    const hours = variant === "discrepancy" && i === 4 ? d.hours + 0.5 : d.hours;
    return {
      id: String(i + 1),
      shiftId: d.shiftId,
      date: d.date,
      description: `Verpleegkundige zorg ${d.department}, ${d.start}–${d.end}`,
      hours,
      unitPriceCents: price,
      netCents: lineAmount(hours, price),
      note: d.night ? `Dienst ${d.shiftId}, incl. nachttoeslag ${NIGHT_PCT}%` : `Dienst ${d.shiftId}`,
    };
  });
  if (variant === "discrepancy") {
    // ...and a day that the institution never approved (shift cancelled).
    const date = `${start.slice(0, 8)}29`;
    lines.push({
      id: String(lines.length + 1),
      shiftId: `SH-${date.replace(/-/g, "").slice(2)}-499`,
      date,
      description: "Verpleegkundige zorg Verpleegafdeling 3B, 07:00–15:30",
      hours: 8,
      unitPriceCents: RATE,
      netCents: lineAmount(8, RATE),
      note: `Dienst SH-${date.replace(/-/g, "").slice(2)}-499`,
    });
  }
  const issueDate = addDays(end, 3);
  return {
    number: `ELAM7K-${end.slice(0, 4)}-${variant === "clean" ? "0012" : "0013"}`,
    issueDate,
    dueDate: addDays(issueDate, 30),
    periodStart: start,
    periodEnd: end,
    supplier: PROFESSIONAL,
    customer: INSTITUTION,
    orderReference: PO,
    buyerReference: COST_CENTER,
    costCenter: COST_CENTER,
    exemptionReason: "Vrijgesteld van btw op grond van art. 11 lid 1 sub g Wet OB",
    lines,
    totalCents: lines.reduce((s, l) => s + l.netCents, 0),
  };
}

/** The institution's own record: hours it approved on the platform, its PO and what it already received. */
export function demoInstitutionContext(today: string): InstitutionContext {
  return {
    institution: INSTITUTION.name,
    kvk: INSTITUTION.kvk,
    purchaseOrders: [{ number: PO, supplierKvk: PROFESSIONAL.kvk, remainingCents: 600_000, costCenter: COST_CENTER, open: true }],
    approvedShifts: demoDeclarations(today).map((d) => ({ shiftId: d.shiftId, date: d.date, hours: d.hours, rateCents: d.rateCents, night: d.night, costCenter: COST_CENTER })),
    alreadyInvoicedShiftIds: [],
    receivedInvoiceNumbers: [`ELAM7K-${today.slice(0, 4)}-0011`],
    paymentTermDays: 30,
  };
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** UBL 2.1 / Peppol BIS Billing 3.0 invoice: one header, one InvoiceLine per worked day, VAT exempt (category E). */
export function monthlyInvoiceUbl(inv: MonthlyInvoice): string {
  const total = fromCents(inv.totalCents);
  const lines = inv.lines.map((l) => `
  <cac:InvoiceLine>
    <cbc:ID>${l.id}</cbc:ID>
    <cbc:Note>${esc(l.note)}</cbc:Note>
    <cbc:InvoicedQuantity unitCode="HUR">${l.hours}</cbc:InvoicedQuantity>
    <cbc:LineExtensionAmount currencyID="EUR">${fromCents(l.netCents)}</cbc:LineExtensionAmount>
    <cbc:AccountingCost>${esc(inv.costCenter)}</cbc:AccountingCost>
    <cac:InvoicePeriod><cbc:StartDate>${l.date}</cbc:StartDate><cbc:EndDate>${l.date}</cbc:EndDate></cac:InvoicePeriod>
    <cac:Item>
      <cbc:Name>${esc(l.description)}</cbc:Name>
      <cac:SellersItemIdentification><cbc:ID>${esc(l.shiftId)}</cbc:ID></cac:SellersItemIdentification>
      <cac:ClassifiedTaxCategory><cbc:ID>E</cbc:ID><cbc:Percent>0</cbc:Percent><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:ClassifiedTaxCategory>
    </cac:Item>
    <cac:Price><cbc:PriceAmount currencyID="EUR">${fromCents(l.unitPriceCents)}</cbc:PriceAmount></cac:Price>
  </cac:InvoiceLine>`).join("");
  return `<?xml version="1.0" encoding="UTF-8"?>
<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2" xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2" xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">
  <cbc:CustomizationID>urn:cen.eu:en16931:2017#compliant#urn:fdc:peppol.eu:2017:poacc:billing:3.0</cbc:CustomizationID>
  <cbc:ProfileID>urn:fdc:peppol.eu:2017:poacc:billing:01:1.0</cbc:ProfileID>
  <cbc:ID>${esc(inv.number)}</cbc:ID>
  <cbc:IssueDate>${inv.issueDate}</cbc:IssueDate>
  <cbc:DueDate>${inv.dueDate}</cbc:DueDate>
  <cbc:InvoiceTypeCode>380</cbc:InvoiceTypeCode>
  <cbc:Note>Verzamelfactuur ${inv.periodStart} t/m ${inv.periodEnd}: één regel per gewerkte dienst. Opgemaakt via CaredIn namens de zorgprofessional.</cbc:Note>
  <cbc:DocumentCurrencyCode>EUR</cbc:DocumentCurrencyCode>
  <cbc:AccountingCost>${esc(inv.costCenter)}</cbc:AccountingCost>
  <cbc:BuyerReference>${esc(inv.buyerReference)}</cbc:BuyerReference>
  <cac:InvoicePeriod><cbc:StartDate>${inv.periodStart}</cbc:StartDate><cbc:EndDate>${inv.periodEnd}</cbc:EndDate></cac:InvoicePeriod>
  <cac:OrderReference><cbc:ID>${esc(inv.orderReference)}</cbc:ID></cac:OrderReference>
  <cac:AccountingSupplierParty>
    <cac:Party>
      <cac:PartyName><cbc:Name>${esc(inv.supplier.tradeName)}</cbc:Name></cac:PartyName>
      <cac:PostalAddress><cbc:CityName>${esc(inv.supplier.city)}</cbc:CityName><cac:Country><cbc:IdentificationCode>NL</cbc:IdentificationCode></cac:Country></cac:PostalAddress>
      <cac:PartyLegalEntity><cbc:RegistrationName>${esc(inv.supplier.name)}</cbc:RegistrationName><cbc:CompanyID schemeID="0106">${inv.supplier.kvk}</cbc:CompanyID></cac:PartyLegalEntity>
    </cac:Party>
  </cac:AccountingSupplierParty>
  <cac:AccountingCustomerParty>
    <cac:Party>
      <cac:PartyName><cbc:Name>${esc(inv.customer.name)}</cbc:Name></cac:PartyName>
      <cac:PostalAddress><cbc:CityName>${esc(inv.customer.city)}</cbc:CityName><cac:Country><cbc:IdentificationCode>NL</cbc:IdentificationCode></cac:Country></cac:PostalAddress>
      <cac:PartyLegalEntity><cbc:RegistrationName>${esc(inv.customer.name)}</cbc:RegistrationName><cbc:CompanyID schemeID="0106">${inv.customer.kvk}</cbc:CompanyID></cac:PartyLegalEntity>
    </cac:Party>
  </cac:AccountingCustomerParty>
  <cac:PaymentMeans>
    <cbc:PaymentMeansCode>58</cbc:PaymentMeansCode>
    <cbc:PaymentID>${esc(inv.number)}</cbc:PaymentID>
    <cac:PayeeFinancialAccount><cbc:ID>${inv.supplier.iban}</cbc:ID></cac:PayeeFinancialAccount>
  </cac:PaymentMeans>
  <cac:TaxTotal>
    <cbc:TaxAmount currencyID="EUR">0.00</cbc:TaxAmount>
    <cac:TaxSubtotal>
      <cbc:TaxableAmount currencyID="EUR">${total}</cbc:TaxableAmount>
      <cbc:TaxAmount currencyID="EUR">0.00</cbc:TaxAmount>
      <cac:TaxCategory><cbc:ID>E</cbc:ID><cbc:Percent>0</cbc:Percent><cbc:TaxExemptionReason>${esc(inv.exemptionReason)}</cbc:TaxExemptionReason><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:TaxCategory>
    </cac:TaxSubtotal>
  </cac:TaxTotal>
  <cac:LegalMonetaryTotal>
    <cbc:LineExtensionAmount currencyID="EUR">${total}</cbc:LineExtensionAmount>
    <cbc:TaxExclusiveAmount currencyID="EUR">${total}</cbc:TaxExclusiveAmount>
    <cbc:TaxInclusiveAmount currencyID="EUR">${total}</cbc:TaxInclusiveAmount>
    <cbc:PayableAmount currencyID="EUR">${total}</cbc:PayableAmount>
  </cac:LegalMonetaryTotal>${lines}
</Invoice>
`;
}
