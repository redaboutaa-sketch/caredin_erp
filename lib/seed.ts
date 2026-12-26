// Demo data. Every amount and name below is fictitious (supplier names are the
// kind of services CaredIn uses; IBANs, invoice numbers and institutions are
// invented). Dates are relative to today so the demo always looks current.
// The seed goes through the real services, so every status, posting and audit
// entry is produced by the same rules as in normal use.

import { run, get, all, today } from "./db";
import { addDays } from "./domain/money";
import { ingestInvoice, approveInvoice } from "./services/ap";
import { createPaymentRun } from "./services/payments";
import { importCamt } from "./services/bank";
import { importServiceInvoices, importZzpInvoices } from "./services/ar";
import { changeVendorIban } from "./services/masterdata";
import { buildCamt053, type CamtEntryInput } from "./demo/builders";
import type { ParsedInvoice } from "./domain/ubl";

export const COMPANY_IBAN = "NL79INGB1113734071";

const USERS = [
  ["u_clerk", "Sanne de Vries", "sanne@caredin.example", "AP_CLERK", null],
  ["u_plat", "Daan Jansen", "daan@caredin.example", "BUDGET_OWNER", "PLAT"],
  ["u_sales", "Noor Bakker", "noor@caredin.example", "BUDGET_OWNER", "SALES"],
  ["u_ops", "Bram Peters", "bram@caredin.example", "BUDGET_OWNER", "OPS"],
  ["u_fin", "Femke Visser", "femke@caredin.example", "FINANCE_MANAGER", null],
  ["u_owner", "Directie (owner)", "directie@caredin.example", "OWNER", null],
] as const;

const GL = [
  ["1100", "Bank ING", "ASSET"], ["1300", "Debiteuren", "ASSET"], ["1510", "Te vorderen btw (voorbelasting)", "ASSET"],
  ["1600", "Crediteuren", "LIABILITY"], ["1710", "Af te dragen btw", "LIABILITY"], ["1720", "Btw verlegd (verschuldigd)", "LIABILITY"],
  ["4000", "Hosting en infrastructuur", "EXPENSE"], ["4010", "Software-abonnementen", "EXPENSE"], ["4020", "AI- en API-diensten", "EXPENSE"],
  ["4100", "Marketing", "EXPENSE"], ["4200", "Inhuur ontwikkeling", "EXPENSE"], ["4300", "Juridisch en advies", "EXPENSE"],
  ["4400", "Bankkosten", "EXPENSE"], ["4500", "Telefonie en internet", "EXPENSE"], ["4600", "Huisvesting", "EXPENSE"],
  ["4700", "Kantoorkosten", "EXPENSE"], ["8000", "Omzet platformfee", "REVENUE"], ["8010", "Omzet credits (app stores)", "REVENUE"],
] as const;

const COST_CENTERS = [
  ["PLAT", "Platform & IT", "u_plat", 12_000_000],
  ["SALES", "Sales & Marketing", "u_sales", 6_000_000],
  ["OPS", "Operations & Support", "u_ops", 2_500_000],
  ["GA", "General & Administration", "u_ops", 4_000_000],
] as const;

interface VendorSeed {
  id: string; name: string; country: string; kvk?: string; vat?: string; iban?: string; bic?: string; gl: string; cc: string;
  method: "TRANSFER" | "DIRECT_DEBIT" | "CARD"; terms: number; poRequired?: boolean; keywords: string; bankName: string;
  monthly?: number; vatPct: number; contract?: string;
}

const VENDORS: VendorSeed[] = [
  { id: "v_vercel", name: "Vercel Inc.", country: "US", gl: "4000", cc: "PLAT", method: "CARD", terms: 7, keywords: "vercel", bankName: "VERCEL INC.", monthly: 18_000, vatPct: 0, contract: "Hosting web app (Pro + usage)" },
  { id: "v_supabase", name: "Supabase Inc.", country: "US", gl: "4000", cc: "PLAT", method: "CARD", terms: 7, keywords: "supabase", bankName: "SUPABASE", monthly: 9_500, vatPct: 0, contract: "Managed PostgreSQL" },
  { id: "v_azure", name: "Microsoft Ireland Operations Ltd", country: "IE", gl: "4000", cc: "PLAT", method: "DIRECT_DEBIT", terms: 10, keywords: "microsoft,azure", bankName: "MICROSOFT IRELAND OPERATIONS", monthly: 21_000, vatPct: 0, contract: "Azure Blob Storage + Entra ID" },
  { id: "v_anthropic", name: "Anthropic PBC", country: "US", gl: "4020", cc: "PLAT", method: "CARD", terms: 7, keywords: "anthropic", bankName: "ANTHROPIC, PBC", monthly: 40_000, vatPct: 0, contract: "Claude API" },
  { id: "v_resend", name: "Resend Inc.", country: "US", gl: "4010", cc: "PLAT", method: "CARD", terms: 7, keywords: "resend", bankName: "RESEND", monthly: 1_800, vatPct: 0, contract: "Transactional e-mail" },
  { id: "v_sentry", name: "Functional Software Inc. (Sentry)", country: "US", gl: "4010", cc: "PLAT", method: "CARD", terms: 7, keywords: "sentry,functional software", bankName: "SENTRY", monthly: 2_600, vatPct: 0, contract: "Error monitoring" },
  { id: "v_google", name: "Google Cloud EMEA Ltd", country: "IE", gl: "4010", cc: "GA", method: "DIRECT_DEBIT", terms: 10, keywords: "google cloud,google workspace", bankName: "GOOGLE CLOUD EMEA LTD", monthly: 8_400, vatPct: 0, contract: "Google Workspace (7 seats)" },
  { id: "v_kpn", name: "KPN B.V.", country: "NL", gl: "4500", cc: "GA", method: "DIRECT_DEBIT", terms: 14, keywords: "kpn", bankName: "KPN B.V.", monthly: 6_500, vatPct: 21, contract: "Mobile and internet" },
  { id: "v_werkplek", name: "Werkplek Utrecht B.V.", country: "NL", kvk: "81234567", vat: "NL862345678B01", iban: "NL35ABNA1151645428", bic: "ABNANL2A", gl: "4600", cc: "GA", method: "TRANSFER", terms: 14, keywords: "werkplek utrecht", bankName: "WERKPLEK UTRECHT BV", monthly: 145_000, vatPct: 21, contract: "Office space, 6 desks" },
  { id: "v_smit", name: "Boekhoudpraktijk Smit", country: "NL", kvk: "70123456", vat: "NL001234567B02", iban: "NL03RABO1189556785", bic: "RABONL2U", gl: "4300", cc: "GA", method: "TRANSFER", terms: 14, keywords: "smit", bankName: "BOEKHOUDPRAKTIJK SMIT", monthly: 45_000, vatPct: 21, contract: "Bookkeeping and VAT returns" },
  { id: "v_vandijk", name: "Van Dijk Software", country: "NL", kvk: "85566778", vat: "NL004455667B01", iban: "NL05BUNQ1227468142", bic: "BUNQNL2A", gl: "4200", cc: "PLAT", method: "TRANSFER", terms: 30, keywords: "van dijk software", bankName: "VAN DIJK SOFTWARE", vatPct: 21 },
  { id: "v_groei", name: "Groeiburo Marketing B.V.", country: "NL", kvk: "77665544", vat: "NL859988776B01", iban: "NL75TRIO1265379499", bic: "TRIONL2U", gl: "4100", cc: "SALES", method: "TRANSFER", terms: 30, keywords: "groeiburo", bankName: "GROEIBURO MARKETING BV", vatPct: 21 },
  { id: "v_meijer", name: "Meijer & Partners Advocaten", country: "NL", kvk: "34112233", vat: "NL812233445B01", iban: "NL97INGB1303290856", bic: "INGBNL2A", gl: "4300", cc: "GA", method: "TRANSFER", terms: 30, poRequired: false, keywords: "meijer", bankName: "MEIJER EN PARTNERS ADVOCATEN", vatPct: 21 },
];

const INSTITUTIONS = [
  ["Zorggroep De Linde", "41001001", "crediteuren@delinde.example"],
  ["Thuiszorg Het Anker", "41001002", "facturen@hetanker.example"],
  ["GGZ Kompas Utrecht", "41001003", "administratie@ggzkompas.example"],
  ["Stichting Zonnehuis Noord", "41001004", "inkoop@zonnehuis.example"],
  ["Woonzorg Parkzicht", "41001005", "finance@parkzicht.example"],
  ["Jeugdzorg Vlietstroom", "41001006", "facturen@vlietstroom.example"],
  ["Verpleeghuis Hofstede", "41001007", "crediteuren@hofstede.example"],
  ["Wijkzorg Oost", "41001008", "admin@wijkzorgoost.example"],
] as const;

function inv(v: VendorSeed, number: string, date: string, netCents: number, description: string, vatPct = v.vatPct): ParsedInvoice {
  const vat = Math.round((netCents * vatPct) / 100);
  return {
    supplierName: v.name, supplierCountry: v.country, supplierVat: v.vat ?? null, supplierKvk: v.kvk ?? null, supplierIban: v.iban ?? null,
    invoiceNumber: number, invoiceDate: date, dueDate: v.terms ? addDays(date, v.terms) : date, currency: "EUR",
    netCents, vatCents: vat, grossCents: netCents + vat, orderReference: null,
    lines: [{ description, quantity: 1, netCents, vatPercent: vatPct, vatCategory: vatPct > 0 ? "S" : "AE" }],
  };
}

async function ingestAt(p: ParsedInvoice, date: string, by = "u_clerk", source: "UBL" | "MANUAL" | "PDF_AI" = "UBL", confidence: number | null = null) {
  return ingestInvoice(p, { source, enteredBy: by, receivedAt: `${date}T09:00:00.000Z`, fileName: source === "UBL" ? `${p.invoiceNumber}.xml` : source === "PDF_AI" ? `${p.invoiceNumber}.pdf` : null, confidence });
}

export async function seed(): Promise<void> {
  const T = today();
  const ins = (sql: string, ...p: (string | number | null)[]) => run(sql, ...p);

  await ins("INSERT INTO settings (key, value) VALUES ('company_name', 'CaredIn B.V. (demo)'), ('company_iban', ?), ('company_bic', 'INGBNL2A')", COMPANY_IBAN);
  for (const u of USERS) await ins("INSERT INTO users (id, name, email, role, cost_center) VALUES (?, ?, ?, ?, ?)", ...u);
  for (const g of GL) await ins("INSERT INTO gl_accounts (code, name, type) VALUES (?, ?, ?)", ...g);
  for (const c of COST_CENTERS) await ins("INSERT INTO cost_centers (code, name, owner_id, annual_budget_cents) VALUES (?, ?, ?, ?)", ...c);
  for (const v of VENDORS) {
    await ins(`INSERT INTO vendors (id, name, country, kvk, vat_number, iban, bic, email, default_gl, default_cost_center, payment_method, payment_terms_days, po_required, match_keywords, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      v.id, v.name, v.country, v.kvk ?? null, v.vat ?? null, v.iban ?? null, v.bic ?? null, null, v.gl, v.cc, v.method, v.terms, v.poRequired === false ? 0 : 1, v.keywords, addDays(T, -400));
  }

  // Contracts (subscriptions) and purchase orders.
  let n = 0;
  const po = async (vendor: string, desc: string, kind: string, amount: number, cc: string, gl: string, from: string, by: string, tol = 5) => {
    n++;
    const id = `po_${n}`;
    await ins(`INSERT INTO purchase_orders (id, number, vendor_id, description, kind, period, amount_cents, tolerance_pct, cost_center, gl_account, valid_from, valid_to, status, requested_by, approved_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 'OPEN', ?, 'u_fin', ?)`,
      id, `${kind === "SUBSCRIPTION" ? "CT" : "PO"}-2026-${String(n).padStart(4, "0")}`, vendor, desc, kind, kind === "SUBSCRIPTION" ? "MONTHLY" : null, amount, tol, cc, gl, from, by, `${from}T08:00:00.000Z`);
  };
  for (const v of VENDORS.filter((x) => x.monthly)) await po(v.id, v.contract!, "SUBSCRIPTION", v.monthly!, v.cc, v.gl, "2026-01-01", v.cc === "PLAT" ? "u_plat" : "u_ops", v.method === "CARD" ? 10 : 5);
  await po("v_vandijk", "iOS app sprint Q4 (fixed scope)", "ONE_OFF", 1_400_000, "PLAT", "4200", addDays(T, -90), "u_plat");
  await po("v_groei", "LinkedIn campaign for care institutions", "ONE_OFF", 600_000, "SALES", "4100", addDays(T, -70), "u_sales");

  // Monthly subscription invoices for the last three months (small variations within tolerance).
  const months = [
    { key: "M2", date: addDays(T, -62) },
    { key: "M1", date: addDays(T, -31) },
    { key: "M0", date: addDays(T, -2) },
  ];
  const ids: Record<string, string> = {};
  for (const m of months) {
    for (const v of VENDORS.filter((x) => x.monthly)) {
      if (v.id === "v_werkplek" && m.key === "M0") continue; // handled below
      let net = v.monthly!;
      if (v.method === "CARD") net = Math.round(net * (1 + ((v.name.length + m.date.charCodeAt(9)) % 7) / 100)); // usage-based
      if (v.id === "v_vercel" && m.key === "M0") net = Math.round(v.monthly! * 1.31); // usage spike
      const number = `${v.id.slice(2, 6).toUpperCase()}-${m.date.slice(0, 7).replace("-", "")}-${String(100 + v.name.length)}`;
      ids[`${v.id}_${m.key}`] = await ingestAt(inv(v, number, m.date, net, v.contract!), m.date);
    }
  }

  const V = Object.fromEntries(VENDORS.map((v) => [v.id, v]));
  // KPN invoice received twice (e-mail and portal).
  const kpnNumber = (await get<{ invoice_number: string }>("SELECT invoice_number FROM ap_invoices WHERE id = ?", ids.v_kpn_M1))!.invoice_number;
  await ingestAt(inv(V.v_kpn, kpnNumber.replace(/-/g, " "), months[1].date, V.v_kpn.monthly!, V.v_kpn.contract!), addDays(months[1].date, 3), "u_clerk", "PDF_AI", 0.97);

  // Office rent: approved by the cost-center owner.
  ids.werk_M0 = await ingestAt(inv(V.v_werkplek, `WU-${T.slice(0, 4)}-${T.slice(5, 7)}11`, addDays(T, -1), 145_000, "Office space, 6 desks"), addDays(T, -1));
  for (const k of ["v_werkplek_M2", "v_werkplek_M1"]) await approveInvoice(ids[k], "u_ops", null);

  // Development work against the one-off PO.
  ids.vd1 = await ingestAt(inv(V.v_vandijk, "VDS-2026-031", addDays(T, -45), 560_000, "iOS app: onboarding and check-in screens (70 h)"), addDays(T, -44));
  await approveInvoice(ids.vd1, "u_plat", "Delivered and accepted in TestFlight");
  await approveInvoice(ids.vd1, "u_fin", null);
  ids.vd2 = await ingestAt(inv(V.v_vandijk, "VDS-2026-038", addDays(T, -6), 620_000, "iOS app: invoices and payments screens (77.5 h)"), addDays(T, -5));
  ids.vd3 = await ingestAt(inv(V.v_vandijk, "VDS-2026-041", addDays(T, -1), 300_000, "iOS app: extra work push notifications (37.5 h)"), T);

  // Marketing campaign, then a bank-detail change just before the next invoice (fraud scenario).
  ids.gr1 = await ingestAt(inv(V.v_groei, "GB-24117", addDays(T, -40), 240_000, "Campaign set-up and first month"), addDays(T, -39));
  await approveInvoice(ids.gr1, "u_sales", null);

  // Legal advice above 10k: three approvals.
  ids.mj = await ingestAt(inv(V.v_meijer, "2026/0457", addDays(T, -8), 1_250_000, "Advice: platform terms, Waadi and Platform Work Directive"), addDays(T, -7));
  await approveInvoice(ids.mj, "u_ops", null);

  // Unknown supplier, keyed in by hand from a paper invoice.
  await ingestAt({
    supplierName: "Drukkerij Noord", supplierCountry: "NL", supplierVat: null, supplierKvk: null, supplierIban: "NL64INGB1568670355",
    invoiceNumber: "DN-8812", invoiceDate: addDays(T, -4), dueDate: addDays(T, 10), currency: "EUR", netCents: 12_000, vatCents: 2_520, grossCents: 14_520,
    orderReference: null, lines: [{ description: "Business cards and flyers", quantity: 1, netCents: 12_000, vatPercent: 21, vatCategory: "S" }],
  }, addDays(T, -3), "u_clerk", "MANUAL");

  // Payment runs for transfer invoices.
  const runA = await createPaymentRun([ids.v_werkplek_M2, ids.v_smit_M2].filter(Boolean), addDays(T, -50), "u_fin");
  const runB = await createPaymentRun([ids.v_werkplek_M1, ids.v_smit_M1, ids.vd1, ids.gr1].filter(Boolean), addDays(T, -14), "u_fin");

  await changeVendorIban("v_groei", "NL48ABNA1492847641", "u_clerk");
  await run("UPDATE vendors SET iban_changed_at = ? WHERE id = 'v_groei'", `${addDays(T, -4)}T10:12:00.000Z`);
  ids.gr2 = await ingestAt(inv(V.v_groei, "GB-24188", addDays(T, -3), 180_000, "Campaign month 2"), addDays(T, -3));

  // Platform-fee invoices (ServiceFactuur) exported by the platform.
  const ar: string[] = ["factuurNummer;factuurDatum;vervalDatum;instelling;kvk;email;uren;bedragExclBtw;btwBedrag;totaalInclBtw;betaaldAt;herinneringAt;aanmaningAt;veertienDagenBriefAt"];
  const arPlan: { offset: number; inst: number; hours: number; pay?: "REF" | "NOREF" | "PARTIAL" | "LATE"; payAfter?: number; dunning?: number }[] = [
    { offset: -80, inst: 0, hours: 212, pay: "REF", payAfter: 24 },
    { offset: -78, inst: 1, hours: 96, pay: "REF", payAfter: 29 },
    { offset: -76, inst: 2, hours: 148, dunning: 3 },
    { offset: -72, inst: 3, hours: 64, pay: "REF", payAfter: 18 },
    { offset: -66, inst: 4, hours: 180, pay: "LATE", payAfter: 41 },
    { offset: -60, inst: 5, hours: 72, dunning: 2 },
    { offset: -52, inst: 0, hours: 236, pay: "REF", payAfter: 26 },
    { offset: -50, inst: 6, hours: 120, pay: "NOREF", payAfter: 30 },
    { offset: -48, inst: 1, hours: 88, pay: "REF", payAfter: 21 },
    { offset: -45, inst: 7, hours: 40, dunning: 1 },
    { offset: -38, inst: 2, hours: 160, pay: "PARTIAL", payAfter: 30 },
    { offset: -24, inst: 0, hours: 228, pay: "REF", payAfter: 20 },
    { offset: -21, inst: 3, hours: 56 },
    { offset: -17, inst: 4, hours: 172 },
    { offset: -10, inst: 6, hours: 132 },
    { offset: -7, inst: 1, hours: 92 },
    { offset: -3, inst: 5, hours: 80 },
    { offset: -1, inst: 7, hours: 48 },
  ];
  const arPayments: CamtEntryInput[] = [];
  arPlan.forEach((p, i) => {
    const number = `CS2026-${String(101 + i).padStart(4, "0")}`;
    const date = addDays(T, p.offset);
    const due = addDays(date, 30);
    const net = p.hours * 300;
    const vat = Math.round(net * 0.21);
    const [name, kvk, email] = INSTITUTIONS[p.inst];
    const d = p.dunning ?? 0;
    const reminder = d >= 1 ? addDays(due, 1) : "";
    const notice = d >= 2 ? addDays(due, 14) : "";
    const finalN = d >= 3 ? addDays(due, 28) : "";
    ar.push([number, date, due, name, kvk, email, String(p.hours), (net / 100).toFixed(2), (vat / 100).toFixed(2), ((net + vat) / 100).toFixed(2), "", reminder, notice, finalN].join(";"));
    if (p.pay) {
      const payDate = addDays(date, p.payAfter!);
      if (payDate < addDays(T, -2)) {
        arPayments.push({
          date: payDate,
          amountCents: p.pay === "PARTIAL" ? Math.round((net + vat) / 2) : net + vat,
          name: name.toUpperCase(),
          remittance: p.pay === "NOREF" ? "Betaling platformkosten" : p.pay === "PARTIAL" ? `Deelbetaling ${number}` : `Factuur ${number} CaredIn`,
        });
      }
    }
  });
  await importServiceInvoices(ar.join("\n"), "u_fin");

  // Bank statements: card and direct-debit charges, payment runs, customer receipts, bank fees.
  const debits: CamtEntryInput[] = [];
  for (const m of months.slice(0, 2)) {
    for (const v of VENDORS.filter((x) => x.monthly && x.method !== "TRANSFER")) {
      const id = ids[`${v.id}_${m.key}`];
      const row = (await get<{ gross_cents: number; invoice_number: string }>("SELECT gross_cents, invoice_number FROM ap_invoices WHERE id = ?", id))!;
      debits.push({
        date: addDays(m.date, v.method === "CARD" ? 1 : 6), amountCents: -row.gross_cents, name: v.bankName,
        remittance: v.method === "DIRECT_DEBIT" ? `Incasso ${v.name} ${row.invoice_number}` : `Kaartbetaling ${v.bankName}`,
      });
    }
  }
  for (const r of [runA, runB]) {
    const runRow = (await get<{ execution_date: string }>("SELECT execution_date FROM payment_runs WHERE id = ?", r))!;
    for (const it of await all<{ end_to_end_id: string; amount_cents: number; name: string; iban: string; invoice_number: string }>(
      `SELECT it.end_to_end_id, it.amount_cents, v.name, v.iban, i.invoice_number FROM payment_run_items it JOIN ap_invoices i ON i.id = it.invoice_id
       JOIN vendors v ON v.id = i.vendor_id WHERE it.payment_run_id = ?`, r,
    )) {
      const iban = it.name.startsWith("Groeiburo") ? "NL75TRIO1265379499" : it.iban;
      debits.push({ date: runRow.execution_date, amountCents: -it.amount_cents, name: it.name.toUpperCase(), iban, remittance: `Factuur ${it.invoice_number}`, endToEndId: it.end_to_end_id });
    }
  }
  const fees: CamtEntryInput[] = [addDays(T, -60), addDays(T, -30)].map((d) => ({ date: d, amountCents: -1_295, name: "ING BANK N.V.", remittance: "Kosten betalingsverkeer" }));
  const others: CamtEntryInput[] = [
    { date: addDays(T, -9), amountCents: -8_999, name: "BOL.COM B.V.", remittance: "Bestelling 4012299381 kantoorartikelen" },
    { date: addDays(T, -12), amountCents: 31_240, name: "GOOGLE PAYMENT IRELAND LTD", remittance: "Google Play payout credits" },
  ];
  const everything = [...debits, ...fees, ...others, ...arPayments].sort((a, b) => a.date.localeCompare(b.date));
  const split = addDays(T, -36);
  const s1 = everything.filter((e) => e.date <= split);
  const s2 = everything.filter((e) => e.date > split);
  const opening = 8_500_000;
  const close1 = s1.reduce((s, e) => s + e.amountCents, opening);
  await importCamt(buildCamt053({ id: `ING-${split.replace(/-/g, "")}-01`, iban: COMPANY_IBAN, from: addDays(T, -70), to: split, openingCents: opening, entries: s1 }), "ing-statement-1.xml", "u_fin");
  await importCamt(buildCamt053({ id: `ING-${addDays(T, -3).replace(/-/g, "")}-02`, iban: COMPANY_IBAN, from: addDays(split, 1), to: addDays(T, -3), openingCents: close1, entries: s2 }), "ing-statement-2.xml", "u_fin");

  // Professionals' invoices to institutions (read-only monitor).
  const zzp: string[] = ["factuurNummer;soort;professional;instelling;status;bedrag;ingediendAt;goedgekeurdAt;akkoordAt;verzondenOp;vervaldatum;betaaldAt;betaaldBevestigdDoor;overgedragenAan;incassoNodig"];
  const pros = ["M. de Boer", "S. El Amrani", "J. Visser", "L. Mulder", "R. Hoekstra", "A. Yilmaz", "K. Smits", "P. van Leeuwen"];
  for (let i = 0; i < 28; i++) {
    const approved = addDays(T, -75 + i * 2.5 | 0);
    const accepted = i % 9 === 4 ? "" : addDays(approved, (i % 4) + 1);
    const term = i % 5 === 0 ? 14 : 30;
    const due = accepted ? addDays(accepted, term) : "";
    const paidAfter = [12, 25, 33, 41, 19, 28][i % 6];
    const paid = accepted && i % 7 !== 3 && i < 22 && addDays(accepted, paidAfter) < T ? addDays(accepted, paidAfter) : "";
    const amount = (6 + (i % 5) * 3) * 4250;
    const code = pros[i % 8].replace(/[^A-Za-z]/g, "").slice(0, 4).toUpperCase();
    zzp.push([
      accepted ? `${code}X-2026-${String(10 + i).padStart(4, "0")}` : `CONCEPT-${i}`,
      i % 6 === 0 ? "VERZAMEL" : "LOS", pros[i % 8], INSTITUTIONS[i % 8][0], paid ? "BETAALD" : "GOEDGEKEURD",
      (amount / 100).toFixed(2), addDays(approved, -2), approved, accepted, accepted, due, paid, paid ? (i % 2 ? "EMPLOYER" : "ZZPER") : "",
      i === 10 ? "Factoring Nederland B.V." : "", i === 3 ? "true" : "false",
    ].join(";"));
  }
  await importZzpInvoices(zzp.join("\n"), "u_fin");

  // The seed runs in one go; give the back-dated invoices realistic approval dates
  // (touchless the same day, human approvals within two working days).
  await run(`UPDATE ap_invoices SET approved_at = CASE
         WHEN id IN (SELECT entity_id FROM audit_log WHERE action = 'AUTO_APPROVED') THEN received_at
         ELSE to_char(substr(received_at, 1, 10)::date + 2, 'YYYY-MM-DD') || 'T15:30:00.000Z' END
       WHERE approved_at IS NOT NULL`);
}
