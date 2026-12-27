// Reads a PDF supplier invoice with Claude and returns structured data. The
// result always goes through the same controls as a UBL invoice, and a human
// sees the extraction confidence before anything is approved.

import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { toCents } from "../domain/money";
import type { ParsedInvoice } from "../domain/ubl";
import { pdfReadingEnabled } from "../env";

const InvoiceSchema = z.object({
  supplier_name: z.string(),
  supplier_country_iso2: z.string().describe("ISO 3166-1 alpha-2 country of the supplier's address"),
  supplier_vat_number: z.string().nullable(),
  supplier_kvk_number: z.string().nullable().describe("Dutch Chamber of Commerce number, if shown"),
  supplier_iban: z.string().nullable(),
  invoice_number: z.string(),
  invoice_date: z.string().describe("YYYY-MM-DD"),
  due_date: z.string().nullable().describe("YYYY-MM-DD, or null when not stated"),
  currency: z.string(),
  total_excl_vat: z.number(),
  total_vat: z.number(),
  total_incl_vat: z.number(),
  reverse_charge: z.boolean().describe("True when the invoice states VAT reverse charge / BTW verlegd"),
  lines: z.array(z.object({
    description: z.string(),
    quantity: z.number(),
    amount_excl_vat: z.number(),
    vat_percent: z.number(),
  })),
  confidence: z.number().describe("0 to 1: how sure you are that every field above is read correctly"),
});

export class ExtractionUnavailable extends Error {}

export async function extractInvoiceFromPdf(pdf: Buffer): Promise<{ invoice: ParsedInvoice; confidence: number }> {
  if (!pdfReadingEnabled()) {
    throw new ExtractionUnavailable("Reading PDF invoices is switched off on this installation. Enter the invoice by hand or upload a UBL file.");
  }
  const client = new Anthropic();
  let response;
  try {
    response = await client.beta.messages.parse({
      model: "claude-opus-5-5",
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system:
        "You extract data from supplier invoices for an accounts payable team in the Netherlands. " +
        "Copy numbers exactly as printed. Use null for fields that are not on the invoice; never guess an IBAN or VAT number. " +
        "Amounts are numbers in the invoice currency, without currency symbols.",
      messages: [{
        role: "user",
        content: [
          { type: "document", source: { type: "base64", media_type: "application/pdf", data: pdf.toString("base64") } },
          { type: "text", text: "Extract the invoice data." },
        ],
      }],
      output_config: { format: betaZodOutputFormat(InvoiceSchema) },
    });
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError || (e instanceof Error && /api key|credentials|auth/i.test(e.message))) {
      throw new ExtractionUnavailable("AI extraction is not configured (no Anthropic credentials). Enter the invoice by hand or upload a UBL file.");
    }
    throw e;
  }
  if (response.stop_reason === "refusal" || !response.parsed_output) {
    throw new Error("The invoice could not be read automatically. Enter it by hand.");
  }
  const o = response.parsed_output;
  const country = o.supplier_country_iso2.toUpperCase();
  return {
    confidence: Math.max(0, Math.min(1, o.confidence)),
    invoice: {
      supplierName: o.supplier_name,
      supplierCountry: country,
      supplierVat: o.supplier_vat_number,
      supplierKvk: o.supplier_kvk_number,
      supplierIban: o.supplier_iban,
      invoiceNumber: o.invoice_number,
      invoiceDate: o.invoice_date,
      dueDate: o.due_date,
      currency: o.currency || "EUR",
      netCents: toCents(o.total_excl_vat),
      vatCents: toCents(o.total_vat),
      grossCents: toCents(o.total_incl_vat),
      orderReference: null,
      lines: o.lines.map((l) => ({
        description: l.description,
        quantity: l.quantity,
        netCents: toCents(l.amount_excl_vat),
        vatPercent: l.vat_percent,
        vatCategory: o.reverse_charge ? "AE" : "S",
      })),
    },
  };
}
