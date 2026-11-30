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
  };
}
