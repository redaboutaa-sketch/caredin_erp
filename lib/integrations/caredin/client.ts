// Client of the platform's finance API (docs/05-integration-spec.md §4, §6, §7).
//
// Two things are deliberate here:
// - every answer is checked against a schema that lists the agreed fields only,
//   so anything else the platform might send (an IBAN, an e-mail address of a
//   professional) is dropped before it reaches the database;
// - the only write is the payment of one of CaredIn's own invoices. There is no
//   function that writes on a professional's invoice, and there must never be.

import { z } from "zod";
import { platformConfig } from "./config";

const amount = z.string().regex(/^-?\d+\.\d{2}$/, "amount must be a decimal string with two decimals");
const dateTime = z.string().min(10);
const optionalDate = z.string().min(10).nullable().optional();

export const ServiceInvoice = z.object({
  id: z.string().min(1),
  number: z.string().min(1),
  type: z.enum(["PER_DECLARATIE", "PERIOD"]).optional(),
  issue_date: dateTime,
  due_date: dateTime,
  hours: z.union([z.number(), z.string()]).nullable().optional(),
  amount_excl_vat: amount,
  vat_amount: amount,
  amount_incl_vat: amount,
  employer_id: z.string().min(1),
  paid_at: optionalDate,
  paid_registered_by: z.string().nullable().optional(),
  dunning: z.object({ reminder_at: optionalDate, notice_at: optionalDate, final_notice_at: optionalDate }).nullable().optional(),
  updated_at: dateTime,
});
export type ServiceInvoice = z.infer<typeof ServiceInvoice>;

export const ProfessionalInvoice = z.object({
  id: z.string().min(1),
  kind: z.enum(["DECLARATIE", "VERZAMELFACTUUR"]),
  number: z.string().nullable(),
  status: z.string(),
  amount,
  submitted_at: optionalDate,
  approved_at: optionalDate,
  issued_at: optionalDate,
  due_date: optionalDate,
  sent_at: optionalDate,
  paid_at: optionalDate,
  paid_confirmed_by: z.string().nullable().optional(),
  collection_needed: z.boolean().optional(),
  factored_to: z.string().nullable().optional(),
  professional: z.object({ display_name: z.string(), trade_name: z.string().nullable().optional() }),
  employer_id: z.string().min(1),
  bundle_id: z.string().nullable().optional(),
  updated_at: dateTime,
});
export type ProfessionalInvoice = z.infer<typeof ProfessionalInvoice>;

export const Employer = z.object({
  id: z.string().min(1),
  company_name: z.string(),
  kvk: z.string().nullable().optional(),
  billing_email: z.string().nullable().optional(),
});
export type Employer = z.infer<typeof Employer>;

/** A call the platform answered with an error, or that did not get through. */
export class PlatformError extends Error {
  constructor(message: string, readonly status: number, readonly code: string, readonly retryAfterSeconds?: number) {
    super(message);
  }
  /** Worth trying again later: the network, the platform being down or busy, or a key problem someone has to fix. */
  get retryable(): boolean {
    return this.status === 0 || this.status >= 500 || this.status === 429 || this.status === 401 || this.status === 403;
  }
}

const TIMEOUT_MS = 20_000;

async function call(method: "GET" | "POST", path: string, body?: unknown): Promise<any> {
  const cfg = platformConfig();
  if (!cfg) throw new PlatformError("The connection to the platform is not configured", 0, "NOT_CONFIGURED");
  let res: Response;
  try {
    res = await fetch(`${cfg.url}/api/v1/finance${path}`, {
      method,
      headers: { Authorization: `Bearer ${cfg.key}`, Accept: "application/json", ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: "error",
      cache: "no-store",
    });
  } catch (e) {
    // Never the request itself in the message: it carries the key.
    throw new PlatformError(`The platform could not be reached (${e instanceof Error ? e.name : "error"})`, 0, "UNREACHABLE");
  }
  let json: any = null;
  try {
    json = await res.json();
  } catch {
    /* an error page without JSON: the status says enough */
  }
  if (!res.ok) {
    const code = typeof json?.error?.code === "string" ? json.error.code : `HTTP_${res.status}`;
    const message = typeof json?.error?.message === "string" ? json.error.message.slice(0, 200) : `The platform answered ${res.status}`;
    const retryAfter = Number(res.headers.get("retry-after"));
    throw new PlatformError(message, res.status, code, Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : undefined);
  }
  return json;
}

const MAX_PAGES = 500;

/** Reads every page of a resource changed since the given moment, checked against its schema. */
export async function listChanged<T>(resource: "service-invoices" | "professional-invoices" | "employers", schema: z.ZodType<T>, updatedSince: string | null): Promise<T[]> {
  const out: T[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < MAX_PAGES; page++) {
    const q = new URLSearchParams({ limit: "200" });
    if (updatedSince) q.set("updated_since", updatedSince);
    if (cursor) q.set("cursor", cursor);
    const json = await call("GET", `/${resource}?${q}`);
    const parsed = z.object({ data: z.array(schema), next_cursor: z.string().nullable() }).safeParse(json);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      throw new PlatformError(`The platform's answer for ${resource} does not follow the agreed format (${issue.path.join(".")}: ${issue.message})`, 200, "CONTRACT");
    }
    out.push(...parsed.data.data);
    cursor = parsed.data.next_cursor;
    if (!cursor) return out;
  }
  throw new PlatformError(`Too many pages for ${resource}`, 200, "CONTRACT");
}

export interface PaymentReport { paid_at: string; amount: string; bank_reference: string; counterparty_name: string | null; source: "BANK" }

/** Reports the payment of one of CaredIn's own invoices (§7.1). Repeating it with the same bank reference changes nothing. */
export async function reportServiceInvoicePayment(invoiceNumber: string, report: PaymentReport): Promise<{ paid_at: string | null; paid_registered_by: string | null }> {
  const json = await call("POST", `/service-invoices/${encodeURIComponent(invoiceNumber)}/payment`, report);
  const parsed = z.object({ number: z.string(), paid_at: optionalDate, paid_registered_by: z.string().nullable().optional() }).safeParse(json);
  if (!parsed.success || parsed.data.number !== invoiceNumber) throw new PlatformError("The platform's answer to the payment does not follow the agreed format", 200, "CONTRACT");
  return { paid_at: parsed.data.paid_at ?? null, paid_registered_by: parsed.data.paid_registered_by ?? null };
}
