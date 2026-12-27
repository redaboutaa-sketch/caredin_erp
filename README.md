# CaredIn Finance Hub (POC)

A standalone finance back-office for CaredIn, centred on invoices:
- **purchase-to-pay** (purchase orders, invoice intake, controls, approvals, SEPA payments);
- **accounts receivable** for CaredIn's platform-fee invoices;
- **automatic bank reconciliation**;
- a **general ledger with a VAT return draft**.

It does not modify the CaredIn platform. It is fed by the platform's exports and by the bank.

> **Proof of concept, demo data only.** Supplier names reflect the kind of services CaredIn buys. All amounts, invoice numbers, IBANs, institutions and people are fictitious.

## Documentation (French)
1. [Audit of the current invoicing process](docs/01-audit-facturation.md): flows, state machines, manual tasks, 10 anomalies found in the platform code, legal constraints.
2. [ERP proposal](docs/02-proposition-erp.md): scope, target process, approval rules, automation, build vs buy, roadmap.
3. [Interface contract with the platform](docs/03-interface-caredin.md): CSV formats, bank formats, future API.
4. [Demo script](docs/04-scenario-demo.md): 15 minutes, step by step.
5. [Integration specification CaredIn ↔ Finance Hub](docs/05-integration-spec.md) (English): read API, payment write-back, signed events, security, rollout.
6. [Daily work, monthly invoice](docs/06-monthly-invoicing.md) (English, [PDF](docs/06-monthly-invoicing.pdf)): the daily declaration / monthly invoice principle and its legal limits.
7. [Prompts for the CaredIn platform](docs/07-caredin-api-prompts.md) (English): five Claude Code prompts implementing the platform prerequisites.

## Run it

Requires Node.js 22 or later. The database is PostgreSQL: set `DATABASE_URL` to use a server; without it, local development and the tests run on an embedded PostgreSQL (PGlite) with the same SQL and the same migrations, so nothing has to be installed.

```bash
npm install
```

```bash
npm run dev
```

Open http://localhost:3100. The demo database is created on first start (in `data/pgdata` when no `DATABASE_URL` is set), with dates relative to today. To start again from scratch, stop the server, then:

```bash
npm run reset
```

Reading PDF invoices with Claude is optional. Copy `.env.example` to `.env.local` and set `ANTHROPIC_API_KEY`. Without it, upload UBL e-invoices (see `samples/`) or key invoices in by hand.

## Demo and production

`APP_MODE` says which installation this is; everything else follows from it.

| | `demo` (default outside production) | `production` (default on a production build) |
|---|---|---|
| Sign-in | Role switcher on fictitious users, one shared password on the server | Personal login through Supabase Auth |
| Data on first start | Fictitious demo data | Chart of accounts, cost centers, the company and one owner (from `INITIAL_OWNER_*` and `COMPANY_*`); nothing else |
| Reset button, bank simulation, sample files, monthly-invoice demo | Available | Absent (the pages answer 404) |
| Reading PDF invoices with Claude | With an API key | Off unless `PDF_AI_ENABLED=1` |

Each installation has its own database, and each database is marked as demo or production on its first start. A production installation refuses to start on a demo database, on an unmarked database that already holds data, or with a demo setting present (`DEMO_USER`, `DEMO_PASSWORD`, `DEMO_RESET`, `ERP_TODAY`). A demo installation refuses a production database, and the reset checks the mark again before it empties anything.

## Connection to the CaredIn platform

With `CAREDIN_API_URL` and `CAREDIN_API_KEY` set, the Finance Hub is a client of the platform's finance API as specified in [docs/05-integration-spec.md](docs/05-integration-spec.md). That API does not exist on the platform yet; until it does, the code runs against a stand-in server written from the specification (`fake-platform/`, `npm run fake-platform`), with fictitious data.

**Collection** (every 15 minutes, and on demand from Receivables): CaredIn's fee invoices and, read-only, the professionals' invoices changed since the last successful run.

- The platform stays the source: collected invoices keep the platform's id and are never changed here. If the platform later shows another amount for an invoice already booked, the booked amount stays and the difference is flagged in the audit trail.
- Answers are checked against the agreed fields; anything else is dropped before it reaches the database, and an answer that breaks the format stores nothing.
- Test accounts are refused even if the platform sends one.
- A failure keeps the place reached, shows on the Receivables screen, and the next run catches up.

**Payment reports**: when a bank line is booked against a collected fee invoice, the payment is queued for the platform (`POST /service-invoices/{number}/payment`).

- Nothing is sent without a booked bank line for exactly the invoice amount; this is checked again at the moment of sending. Partial payments stay here.
- A match made by the machine waits for a person with the right to reconcile, unless `CAREDIN_WRITEBACK_AUTO=1`.
- The bank reference makes the report repeatable: sending it twice changes nothing.
- "Already paid" and "amount mismatch" answers stop the report for a person to look at; network and server errors are retried (1, 5, 30 minutes, 2, 6, 24 hours), then stopped after ten attempts.
- Only CaredIn's own invoices can be reported. There is no code path, and no database line possible, for a payment of a professional's invoice: that money never passes through CaredIn.

Not built yet: withdrawing a report (`DELETE`, spec §7.2), credit transactions (§6.5) and events (§8).

## Sign-in and roles

In production each person signs in with their own e-mail address and password through Supabase Auth; the session is kept in HTTP-only cookies and checked on the server. Set `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `APP_URL`.

Access needs two things: a sign-in account at Supabase (invite people from the Supabase dashboard, and switch public sign-up off), and a line in **Users and roles** with the same e-mail address, added by the owner. The first sign-in links the two. A deactivated user can no longer sign in or act; their history stays.

What each role may do is one table, `lib/domain/permissions.ts`, checked in the services for every change, whatever the screen shows. Segregation of duties on top of it: the person who entered an invoice cannot approve it, the person who changed a bank account cannot verify it, the clerk never creates a payment run, nobody changes their own role, and one active owner always remains. Sign-ins, refused sign-ins and every role change are in the audit trail.

For the Supabase e-mail templates (invitation, password reset), point the link to `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=invite` (or `type=recovery`).

## Production

The production files are in `deploy/production/` (the app behind Traefik, a managed PostgreSQL in the EU, encrypted backups). The step-by-step procedure, with the points where a person must give the go-ahead, is [docs/10-production-runbook.md](docs/10-production-runbook.md). Nothing has been deployed.

## Deploy a password-protected demo on a VPS

Docker Compose with Caddy (automatic HTTPS) and a demo login: see [deploy/README.md](deploy/README.md) (French).

## Tests

```bash
npm test
```

40 tests cover the business rules:
- duplicate detection, PO and contract matching, controls, approval routing and segregation of duties;
- VAT and reverse charge, postings, VAT return, dunning and statutory collection costs;
- payment proposal and reconciliation rules;
- the UBL, CAMT.053 and pain.001 formats;
- an end-to-end flow on the seeded data.

## What the POC shows

| Screen | Highlights |
|---|---|
| Dashboard | Open payables and receivables, touchless rate, cycle time, DSO, auto-reconciliation rate, ageing, spend vs budget |
| Invoice inbox | UBL/Peppol upload, PDF read by Claude, manual entry; status tabs |
| Invoice | 8 automated controls, coding (ledger, cost center, VAT), approval chain, journal entry, history |
| My approvals | Queue per person; approval chain by amount and warnings |
| Payment runs | Proposal by due date, SEPA pain.001 file |
| Bank reconciliation | CAMT.053 import, confidence-scored matching, review queue, demo bank simulator |
| Receivables | Platform-fee invoices, dunning schedule of the platform, paid-status export back to the platform |
| Professionals' invoices | Read-only monitor of zzp invoices: late payers, pending akkoord (CaredIn never handles this money) |
| Monthly invoice (UBL) | A professional's month: one declaration per worked day, one monthly invoice (header + one line per day) as a Peppol UBL file, checked line by line against approved hours as an institution's ERP would |
| Suppliers / Purchase orders | Master data, IBAN-change fraud hold, contracts with tolerance |
| Ledger & VAT | Trial balance, VAT boxes 1a/4a/4b/5b, journal |
| Audit trail | Every human and automatic action |

## Code layout

```
lib/domain/     pure business rules, no I/O (unit tested)
lib/services/   orchestration: database, postings, audit trail
lib/extract/    PDF reading with Claude (structured output)
lib/demo/       UBL / CAMT builders and the bank simulator
lib/seed.ts     demo data, generated through the real services
app/            Next.js pages and server actions
db/migrations/  database schema, as numbered SQL migrations (applied on start, or with `npm run migrate`)
samples/        files to try the upload and import screens
docs/           audit, proposal, interface, demo script
```

Stack: Next.js 15, React 19, TypeScript, PostgreSQL (`pg`, PGlite for tests and local development), `fast-xml-parser`, Anthropic SDK, Vitest.

## Support demonstration

[`support/`](support/README.md) is a separate small application: the support desk rules of the team's mockup, running on invented data. It is a demonstration, not a product.
