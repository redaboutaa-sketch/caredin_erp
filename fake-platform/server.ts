// A stand-in for the CaredIn platform's finance API, written from
// docs/05-integration-spec.md (§4 authentication, §6 read API, §7 payment
// write-back). It is NOT the platform and holds fictitious data only. The
// tests and local demos run the Finance Hub against it.
//
// On purpose it also sends things the Finance Hub must refuse or drop: a test
// account, and fields outside the agreed list (an IBAN, an e-mail address).

import http from "node:http";
import crypto from "node:crypto";
import type { AddressInfo } from "node:net";

export interface FakeEmployer { id: string; company_name: string; kvk: string; billing_email: string; is_test: boolean; updated_at: string }
export interface FakeServiceInvoice {
  id: string; number: string; employer_id: string; issue_date: string; hours: number; net_cents: number; vat_cents: number;
  paid_at: string | null; paid_registered_by: string | null; bank_reference: string | null; updated_at: string;
}
export interface FakeProfessionalInvoice {
  id: string; kind: "DECLARATIE" | "VERZAMELFACTUUR"; number: string | null; status: string; amount_cents: number; employer_id: string;
  professional_name: string; issued_at: string | null; due_date: string | null; paid_at: string | null; bundle_id: string | null; updated_at: string;
}

export interface FakePlatform {
  url: string;
  readKey: string;
  writeKey: string;
  employers: FakeEmployer[];
  serviceInvoices: FakeServiceInvoice[];
  professionalInvoices: FakeProfessionalInvoice[];
  /** Every request received, for assertions. */
  calls: { method: string; path: string; status: number }[];
  /** The next n requests fail with this status (to exercise retries). */
  failNext(n: number, status?: number): void;
  /** Break the contract on purpose: the next service-invoice page carries a float amount. */
  breakContract: boolean;
  touch(row: { updated_at: string }): void;
  close(): Promise<void>;
}

const cents = (n: number) => `${n < 0 ? "-" : ""}${Math.floor(Math.abs(n) / 100)}.${String(Math.abs(n) % 100).padStart(2, "0")}`;
const sha = (s: string) => crypto.createHash("sha256").update(s).digest("hex");
const addDays = (iso: string, days: number) => new Date(new Date(iso).getTime() + days * 86_400_000).toISOString();

function serviceInvoiceJson(i: FakeServiceInvoice) {
  return {
    id: i.id, number: i.number, type: "PERIOD", period: { kind: "FOUR_WEEKS", start: i.issue_date.slice(0, 10), end: i.issue_date.slice(0, 10), transition: false },
    issue_date: i.issue_date, due_date: addDays(i.issue_date, 30), hours: i.hours,
    amount_excl_vat: cents(i.net_cents), vat_rate: 21, vat_amount: cents(i.vat_cents), amount_incl_vat: cents(i.net_cents + i.vat_cents),
    employer_id: i.employer_id, sent_at: i.issue_date, sent_to: "ap@institution.example",
    paid_at: i.paid_at, paid_registered_by: i.paid_registered_by,
    dunning: { reminder_at: null, notice_at: null, final_notice_at: null, collection_needed: false },
    declaration_ids: [], updated_at: i.updated_at,
  };
}

export async function startFakePlatform(port = 0): Promise<FakePlatform> {
  let clock = Date.parse("2026-12-01T08:00:00.000Z");
  const tick = () => new Date((clock += 1000)).toISOString();
  let failures = 0;
  let failureStatus = 503;

  const keys = new Map<string, string[]>();
  const readKey = `cin_test_${crypto.randomBytes(12).toString("hex")}`;
  const writeKey = `cin_test_${crypto.randomBytes(12).toString("hex")}`;
  keys.set(sha(readKey), ["finance:read"]);
  keys.set(sha(writeKey), ["finance:read", "finance:payments:write"]);

  const employers: FakeEmployer[] = [
    { id: "emp_linde", company_name: "Zorggroep De Linde", kvk: "41001001", billing_email: "crediteuren@delinde.example", is_test: false, updated_at: tick() },
    { id: "emp_anker", company_name: "Thuiszorg Het Anker", kvk: "41001002", billing_email: "facturen@hetanker.example", is_test: false, updated_at: tick() },
    { id: "emp_test", company_name: "Test Instelling", kvk: "test_0001", billing_email: "test@test.example", is_test: true, updated_at: tick() },
  ];
  const serviceInvoices: FakeServiceInvoice[] = [];
  const professionalInvoices: FakeProfessionalInvoice[] = [];
  const f: FakePlatform = {
    url: "", readKey, writeKey, employers, serviceInvoices, professionalInvoices, calls: [], breakContract: false,
    failNext(n, status = 503) { failures = n; failureStatus = status; },
    touch(row) { row.updated_at = tick(); },
    close: () => new Promise((r) => server.close(() => r())),
  };
  // 205 invoices so that a first collection needs more than one page of 200.
  for (let n = 1; n <= 205; n++) {
    const net = 10_000 + n * 150;
    serviceInvoices.push({
      id: `sf_${String(n).padStart(4, "0")}`, number: `CS2026-${1000 + n}`, employer_id: n % 2 ? "emp_linde" : "emp_anker",
      issue_date: "2026-11-20T09:00:00.000Z", hours: n, net_cents: net, vat_cents: Math.round(net * 0.21), paid_at: null, paid_registered_by: null,
      bank_reference: null, updated_at: tick(),
    });
  }
  serviceInvoices.push({ id: "sf_test", number: "CS2026-9999", employer_id: "emp_test", issue_date: "2026-11-20T09:00:00.000Z", hours: 1, net_cents: 5000, vat_cents: 1050,
    paid_at: null, paid_registered_by: null, bank_reference: null, updated_at: tick() });
  professionalInvoices.push(
    { id: "vf_1", kind: "VERZAMELFACTUUR", number: "2026-0007", status: "ISSUED", amount_cents: 184_000, employer_id: "emp_linde", professional_name: "Zorgpraktijk Voorbeeld",
      issued_at: "2026-11-25T10:00:00.000Z", due_date: "2026-12-09", paid_at: null, bundle_id: null, updated_at: tick() },
    { id: "dec_1", kind: "DECLARATIE", number: null, status: "GOEDGEKEURD", amount_cents: 92_000, employer_id: "emp_linde", professional_name: "Zorgpraktijk Voorbeeld",
      issued_at: null, due_date: null, paid_at: null, bundle_id: "vf_1", updated_at: tick() },
    { id: "dec_2", kind: "DECLARATIE", number: null, status: "INGEDIEND", amount_cents: 40_000, employer_id: "emp_anker", professional_name: "Voorbeeld Verpleging",
      issued_at: null, due_date: null, paid_at: null, bundle_id: null, updated_at: tick() },
    { id: "dec_test", kind: "DECLARATIE", number: null, status: "INGEDIEND", amount_cents: 1000, employer_id: "emp_test", professional_name: "Test Persoon",
      issued_at: null, due_date: null, paid_at: null, bundle_id: null, updated_at: tick() },
  );

  const visible = (employerId: string) => !employers.find((e) => e.id === employerId)?.is_test;

  function page<T extends { id: string; updated_at: string }>(rows: T[], q: URLSearchParams, render: (r: T) => unknown) {
    const limit = Math.min(200, Math.max(1, Number(q.get("limit") ?? 100)));
    const since = q.get("updated_since");
    const cursor = q.get("cursor") ? JSON.parse(Buffer.from(q.get("cursor")!, "base64url").toString()) as [string, string] : null;
    const sorted = rows
      .filter((r) => !since || r.updated_at >= since)
      .sort((a, b) => (a.updated_at === b.updated_at ? a.id.localeCompare(b.id) : a.updated_at < b.updated_at ? -1 : 1))
      .filter((r) => !cursor || r.updated_at > cursor[0] || (r.updated_at === cursor[0] && r.id > cursor[1]));
    const slice = sorted.slice(0, limit);
    const last = slice[slice.length - 1];
    return { data: slice.map(render), next_cursor: sorted.length > limit ? Buffer.from(JSON.stringify([last.updated_at, last.id])).toString("base64url") : null };
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://fake");
    const send = (status: number, body: unknown, headers: Record<string, string> = {}) => {
      f.calls.push({ method: req.method ?? "", path: url.pathname, status });
      res.writeHead(status, { "Content-Type": "application/json", ...headers });
      res.end(JSON.stringify(body));
    };
    const error = (status: number, code: string, message: string, headers?: Record<string, string>) => send(status, { error: { code, message } }, headers);
    let raw = "";
    for await (const chunk of req) raw += chunk;

    if (failures > 0) {
      failures--;
      return error(failureStatus, failureStatus === 429 ? "RATE_LIMITED" : "UNAVAILABLE", "Try again later", failureStatus === 429 ? { "Retry-After": "120" } : {});
    }
    const bearer = /^Bearer (.+)$/.exec(req.headers.authorization ?? "")?.[1];
    const scopes = bearer ? keys.get(sha(bearer)) : undefined;
    if (!scopes) return error(401, "UNAUTHENTICATED", "Unknown or missing key");
    const base = "/api/v1/finance";
    if (!url.pathname.startsWith(base)) return error(404, "NOT_FOUND", "No such endpoint");
    const path = url.pathname.slice(base.length);

    if (req.method === "GET") {
      if (!scopes.includes("finance:read")) return error(403, "FORBIDDEN", "Scope finance:read is required");
      if (path === "/employers") {
        return send(200, page(employers.filter((e) => !e.is_test), url.searchParams, (e) => ({
          id: e.id, company_name: e.company_name, kvk: e.kvk, address: "Voorbeeldstraat 1", postal_code: "1234 AB", city: "Utrecht",
          billing_email: e.billing_email, service_invoice_period: "FOUR_WEEKS", updated_at: e.updated_at,
        })));
      }
      if (path === "/service-invoices") {
        // The real platform leaves test accounts out. This stand-in leaks one on purpose (see top of file).
        const body = page(serviceInvoices, url.searchParams, serviceInvoiceJson) as { data: any[] };
        if (f.breakContract && body.data[0]) body.data[0].amount_incl_vat = 123.4;
        return send(200, body);
      }
      if (path === "/professional-invoices") {
        return send(200, page(professionalInvoices, url.searchParams, (p) => ({
          id: p.id, kind: p.kind, number: p.number, issued: p.issued_at !== null, status: p.status, amount: cents(p.amount_cents),
          submitted_at: "2026-11-21T08:00:00.000Z", approved_at: "2026-11-23T08:00:00.000Z", auto_approved: false,
          issued_at: p.issued_at, due_date: p.due_date, sent_at: p.issued_at, paid_at: p.paid_at, paid_confirmed_by: p.paid_at ? "EMPLOYER" : null,
          collection_needed: false, factored_to: null,
          // Outside the agreed fields on purpose: the Finance Hub must not keep these.
          professional: { id: "usr_x", display_name: p.professional_name, trade_name: p.professional_name, kvk: "90000001", iban: "NL00FAKE0000000000", email: "prof@person.example" },
          employer_id: p.employer_id, bundle_id: p.bundle_id, updated_at: p.updated_at,
        })));
      }
      return error(404, "NOT_FOUND", "No such endpoint");
    }

    const payment = /^\/service-invoices\/([^/]+)\/payment$/.exec(path);
    if (req.method === "POST" && payment) {
      if (!scopes.includes("finance:payments:write")) return error(403, "FORBIDDEN", "Scope finance:payments:write is required");
      let body: any;
      try { body = JSON.parse(raw); } catch { return error(400, "BAD_REQUEST", "Body must be JSON"); }
      if (typeof body?.paid_at !== "string" || typeof body?.amount !== "string" || typeof body?.bank_reference !== "string" || !body.bank_reference) {
        return error(400, "BAD_REQUEST", "paid_at, amount and bank_reference are required");
      }
      const inv = serviceInvoices.find((i) => i.number === decodeURIComponent(payment[1]) && visible(i.employer_id));
      if (!inv) return error(404, "NOT_FOUND", "No such invoice");
      if (inv.paid_at) {
        if (inv.bank_reference === body.bank_reference) return send(200, serviceInvoiceJson(inv));
        return error(409, "ALREADY_PAID", "The invoice is already registered as paid");
      }
      if (body.amount !== cents(inv.net_cents + inv.vat_cents)) return error(422, "AMOUNT_MISMATCH", "The amount is not the invoice amount including VAT");
      inv.paid_at = body.paid_at; inv.paid_registered_by = "ERP"; inv.bank_reference = body.bank_reference; inv.updated_at = tick();
      return send(200, serviceInvoiceJson(inv));
    }
    // §7.3: no other write exists, in particular none on a professional's invoice.
    return error(404, "NOT_FOUND", "No such endpoint");
  });
  await new Promise<void>((r) => server.listen(port, "127.0.0.1", () => r()));
  f.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return f;
}
