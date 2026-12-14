// Parser for UBL 2.1 / Peppol BIS Billing 3.0 e-invoices: the structured
// format that removes manual keying entirely.

import { parseXml, arr, text } from "./xml";
import { toCents } from "./money";
import { normalizeIban } from "./iban";

export interface ParsedInvoiceLine {
  description: string;
  quantity: number;
  netCents: number;
  vatPercent: number;
  vatCategory: string;
  // Optional detail used by monthly invoices with one line per worked day.
  id?: string;
  unitCode?: string;
  unitPriceCents?: number;
  periodStart?: string | null;
  periodEnd?: string | null;
  accountingCost?: string | null;
  note?: string | null;
  itemId?: string | null;
}

export interface ParsedInvoice {
  supplierName: string;
  supplierCountry: string;
  supplierVat: string | null;
  supplierKvk: string | null;
  supplierIban: string | null;
  invoiceNumber: string;
  invoiceDate: string;
  dueDate: string | null;
  currency: string;
  netCents: number;
  vatCents: number;
  grossCents: number;
  lines: ParsedInvoiceLine[];
  orderReference: string | null;
  buyerReference?: string | null;
  accountingCost?: string | null;
  periodStart?: string | null;
  periodEnd?: string | null;
  customerName?: string | null;
  customerKvk?: string | null;
  exemptionReason?: string | null;
}

export function parseUbl(xml: string): ParsedInvoice {
  const doc = parseXml(xml) as any;
  const inv = doc.Invoice;
  if (!inv) {
    if (doc.CreditNote) throw new Error("Credit notes are not supported in this POC yet");
    throw new Error("Not a UBL invoice (Invoice element missing)");
  }
  const party = inv.AccountingSupplierParty?.Party ?? {};
  const taxSchemes = arr(party.PartyTaxScheme);
  const legal = party.PartyLegalEntity ?? {};
  const totals = inv.LegalMonetaryTotal ?? {};
  const taxTotal = arr(inv.TaxTotal)[0] ?? {};
  const payee = arr(inv.PaymentMeans)[0]?.PayeeFinancialAccount;

  const lines = arr(inv.InvoiceLine).map((l: any) => {
    const tax = l.Item?.ClassifiedTaxCategory ?? {};
    return {
      description: text(l.Item?.Name) || text(l.Item?.Description) || "Line",
      quantity: Number(text(l.InvoicedQuantity) || "1"),
      netCents: toCents(text(l.LineExtensionAmount)),
      vatPercent: Number(text(tax.Percent) || "0"),
      vatCategory: text(tax.ID) || "S",
      id: text(l.ID) || undefined,
      unitCode: (l.InvoicedQuantity && typeof l.InvoicedQuantity === "object" ? String(l.InvoicedQuantity["@unitCode"] ?? "") : "") || undefined,
      unitPriceCents: l.Price?.PriceAmount !== undefined ? toCents(text(l.Price.PriceAmount)) : undefined,
      periodStart: text(l.InvoicePeriod?.StartDate) || null,
      periodEnd: text(l.InvoicePeriod?.EndDate) || null,
      accountingCost: text(l.AccountingCost) || null,
      note: text(l.Note) || null,
      itemId: text(l.Item?.SellersItemIdentification?.ID) || null,
    };
  });

  const netCents = toCents(text(totals.TaxExclusiveAmount) || text(totals.LineExtensionAmount));
  const grossCents = toCents(text(totals.TaxInclusiveAmount) || text(totals.PayableAmount));
  return {
    supplierName: text(arr(party.PartyName)[0]?.Name) || text(legal.RegistrationName),
    supplierCountry: text(party.PostalAddress?.Country?.IdentificationCode).toUpperCase() || "NL",
    supplierVat: text(taxSchemes[0]?.CompanyID) || null,
    supplierKvk: text(legal.CompanyID) || null,
    supplierIban: payee ? normalizeIban(text(payee.ID)) : null,
    invoiceNumber: text(inv.ID),
    invoiceDate: text(inv.IssueDate),
    dueDate: text(inv.DueDate) || text(arr(inv.PaymentTerms)[0]?.PaymentDueDate) || null,
    currency: text(inv.DocumentCurrencyCode) || "EUR",
    netCents,
    vatCents: taxTotal.TaxAmount !== undefined ? toCents(text(taxTotal.TaxAmount)) : grossCents - netCents,
    grossCents,
    lines,
    orderReference: text(inv.OrderReference?.ID) || null,
    buyerReference: text(inv.BuyerReference) || null,
    accountingCost: text(inv.AccountingCost) || null,
    periodStart: text(inv.InvoicePeriod?.StartDate) || null,
    periodEnd: text(inv.InvoicePeriod?.EndDate) || null,
    customerName: text(arr(inv.AccountingCustomerParty?.Party?.PartyName)[0]?.Name) || text(inv.AccountingCustomerParty?.Party?.PartyLegalEntity?.RegistrationName) || null,
    customerKvk: text(inv.AccountingCustomerParty?.Party?.PartyLegalEntity?.CompanyID) || null,
    exemptionReason: text(arr(arr(inv.TaxTotal)[0]?.TaxSubtotal)[0]?.TaxCategory?.TaxExemptionReason) || null,
  };
}
