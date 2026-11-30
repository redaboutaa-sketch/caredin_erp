// Builders for demo documents: UBL e-invoices and CAMT.053 bank statements.
// Used by the seed, the "simulate bank statement" button and the sample files.

import { fromCents } from "../domain/money";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export interface UblInput {
  number: string;
  issueDate: string;
  dueDate: string;
  supplier: { name: string; country: string; vat?: string | null; kvk?: string | null; iban?: string | null; street?: string; city?: string };
  orderRef?: string | null;
  lines: { description: string; quantity: number; netCents: number; vatPercent: number; category?: string }[];
}

export function buildUbl(inv: UblInput): string {
  const net = inv.lines.reduce((s, l) => s + l.netCents, 0);
  const groups = new Map<string, { cat: string; pct: number; base: number; vat: number }>();
  for (const l of inv.lines) {
    const cat = l.category ?? (l.vatPercent > 0 ? "S" : "AE");
    const key = `${cat}-${l.vatPercent}`;
    const g = groups.get(key) ?? { cat, pct: l.vatPercent, base: 0, vat: 0 };
    g.base += l.netCents;
    g.vat += Math.round((l.netCents * l.vatPercent) / 100);
    groups.set(key, g);
  }
  const vat = [...groups.values()].reduce((s, g) => s + g.vat, 0);
  const s = inv.supplier;
  return `<?xml version="1.0" encoding="UTF-8"?>
<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2" xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2" xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">
  <cbc:CustomizationID>urn:cen.eu:en16931:2017#compliant#urn:fdc:peppol.eu:2017:poacc:billing:3.0</cbc:CustomizationID>
  <cbc:ProfileID>urn:fdc:peppol.eu:2017:poacc:billing:01:1.0</cbc:ProfileID>
  <cbc:ID>${esc(inv.number)}</cbc:ID>
  <cbc:IssueDate>${inv.issueDate}</cbc:IssueDate>
  <cbc:DueDate>${inv.dueDate}</cbc:DueDate>
  <cbc:InvoiceTypeCode>380</cbc:InvoiceTypeCode>
  <cbc:DocumentCurrencyCode>EUR</cbc:DocumentCurrencyCode>${inv.orderRef ? `
  <cac:OrderReference><cbc:ID>${esc(inv.orderRef)}</cbc:ID></cac:OrderReference>` : ""}
  <cac:AccountingSupplierParty>
    <cac:Party>
      <cac:PartyName><cbc:Name>${esc(s.name)}</cbc:Name></cac:PartyName>
      <cac:PostalAddress>
        <cbc:StreetName>${esc(s.street ?? "Hoofdstraat 1")}</cbc:StreetName>
        <cbc:CityName>${esc(s.city ?? "Utrecht")}</cbc:CityName>
        <cac:Country><cbc:IdentificationCode>${s.country}</cbc:IdentificationCode></cac:Country>
      </cac:PostalAddress>${s.vat ? `
      <cac:PartyTaxScheme><cbc:CompanyID>${esc(s.vat)}</cbc:CompanyID><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:PartyTaxScheme>` : ""}
      <cac:PartyLegalEntity><cbc:RegistrationName>${esc(s.name)}</cbc:RegistrationName>${s.kvk ? `<cbc:CompanyID schemeID="0106">${esc(s.kvk)}</cbc:CompanyID>` : ""}</cac:PartyLegalEntity>
    </cac:Party>
  </cac:AccountingSupplierParty>
  <cac:AccountingCustomerParty>
    <cac:Party>
      <cac:PartyName><cbc:Name>CaredIn B.V.</cbc:Name></cac:PartyName>
      <cac:PostalAddress><cbc:CityName>Amsterdam</cbc:CityName><cac:Country><cbc:IdentificationCode>NL</cbc:IdentificationCode></cac:Country></cac:PostalAddress>
      <cac:PartyLegalEntity><cbc:RegistrationName>CaredIn B.V.</cbc:RegistrationName></cac:PartyLegalEntity>
    </cac:Party>
  </cac:AccountingCustomerParty>${s.iban ? `
  <cac:PaymentMeans><cbc:PaymentMeansCode>58</cbc:PaymentMeansCode><cac:PayeeFinancialAccount><cbc:ID>${s.iban}</cbc:ID></cac:PayeeFinancialAccount></cac:PaymentMeans>` : ""}
  <cac:TaxTotal>
    <cbc:TaxAmount currencyID="EUR">${fromCents(vat)}</cbc:TaxAmount>${[...groups.values()].map((g) => `
    <cac:TaxSubtotal>
      <cbc:TaxableAmount currencyID="EUR">${fromCents(g.base)}</cbc:TaxableAmount>
      <cbc:TaxAmount currencyID="EUR">${fromCents(g.vat)}</cbc:TaxAmount>
      <cac:TaxCategory><cbc:ID>${g.cat}</cbc:ID><cbc:Percent>${g.pct}</cbc:Percent><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:TaxCategory>
    </cac:TaxSubtotal>`).join("")}
  </cac:TaxTotal>
  <cac:LegalMonetaryTotal>
    <cbc:LineExtensionAmount currencyID="EUR">${fromCents(net)}</cbc:LineExtensionAmount>
    <cbc:TaxExclusiveAmount currencyID="EUR">${fromCents(net)}</cbc:TaxExclusiveAmount>
    <cbc:TaxInclusiveAmount currencyID="EUR">${fromCents(net + vat)}</cbc:TaxInclusiveAmount>
    <cbc:PayableAmount currencyID="EUR">${fromCents(net + vat)}</cbc:PayableAmount>
  </cac:LegalMonetaryTotal>${inv.lines.map((l, i) => `
  <cac:InvoiceLine>
    <cbc:ID>${i + 1}</cbc:ID>
    <cbc:InvoicedQuantity unitCode="C62">${l.quantity}</cbc:InvoicedQuantity>
    <cbc:LineExtensionAmount currencyID="EUR">${fromCents(l.netCents)}</cbc:LineExtensionAmount>
    <cac:Item>
      <cbc:Name>${esc(l.description)}</cbc:Name>
      <cac:ClassifiedTaxCategory><cbc:ID>${l.category ?? (l.vatPercent > 0 ? "S" : "AE")}</cbc:ID><cbc:Percent>${l.vatPercent}</cbc:Percent><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:ClassifiedTaxCategory>
    </cac:Item>
    <cac:Price><cbc:PriceAmount currencyID="EUR">${fromCents(Math.round(l.netCents / (l.quantity || 1)))}</cbc:PriceAmount></cac:Price>
  </cac:InvoiceLine>`).join("")}
</Invoice>
`;
}

export interface CamtEntryInput {
  date: string;
  amountCents: number; // negative = debit
  name: string;
  iban?: string | null;
  remittance?: string | null;
  endToEndId?: string | null;
}

export function buildCamt053(st: { id: string; iban: string; from: string; to: string; openingCents: number; entries: CamtEntryInput[] }): string {
  const closing = st.entries.reduce((s, e) => s + e.amountCents, st.openingCents);
  const bal = (code: string, cents: number, date: string) => `
      <Bal><Tp><CdOrPrtry><Cd>${code}</Cd></CdOrPrtry></Tp><Amt Ccy="EUR">${fromCents(Math.abs(cents))}</Amt><CdtDbtInd>${cents < 0 ? "DBIT" : "CRDT"}</CdtDbtInd><Dt><Dt>${date}</Dt></Dt></Bal>`;
  const entries = st.entries.map((e) => {
    const debit = e.amountCents < 0;
    const party = debit ? "Cdtr" : "Dbtr";
    return `
      <Ntry>
        <Amt Ccy="EUR">${fromCents(Math.abs(e.amountCents))}</Amt>
        <CdtDbtInd>${debit ? "DBIT" : "CRDT"}</CdtDbtInd>
        <Sts>BOOK</Sts>
        <BookgDt><Dt>${e.date}</Dt></BookgDt>
        <ValDt><Dt>${e.date}</Dt></ValDt>
        <NtryDtls><TxDtls>
          <Refs><EndToEndId>${esc(e.endToEndId ?? "NOTPROVIDED")}</EndToEndId></Refs>
          <RltdPties><${party}><Nm>${esc(e.name)}</Nm></${party}>${e.iban ? `<${party}Acct><Id><IBAN>${e.iban}</IBAN></Id></${party}Acct>` : ""}</RltdPties>
          ${e.remittance ? `<RmtInf><Ustrd>${esc(e.remittance)}</Ustrd></RmtInf>` : ""}
        </TxDtls></NtryDtls>
      </Ntry>`;
  }).join("");
  return `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.02">
  <BkToCstmrStmt>
    <GrpHdr><MsgId>${esc(st.id)}</MsgId><CreDtTm>${st.to}T23:59:00</CreDtTm></GrpHdr>
    <Stmt>
      <Id>${esc(st.id)}</Id>
      <CreDtTm>${st.to}T23:59:00</CreDtTm>
      <FrToDt><FrDtTm>${st.from}T00:00:00</FrDtTm><ToDtTm>${st.to}T23:59:59</ToDtTm></FrToDt>
      <Acct><Id><IBAN>${st.iban}</IBAN></Id><Ccy>EUR</Ccy></Acct>${bal("OPBD", st.openingCents, st.from)}${bal("CLBD", closing, st.to)}${entries}
    </Stmt>
  </BkToCstmrStmt>
</Document>
`;
}
