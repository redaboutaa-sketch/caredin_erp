# Prerequisites in the CaredIn platform: prompts for Claude Code

These prompts are meant for the CaredIn team. Run each one with Claude Code **in the `caredin` repository**, on its own branch, and review the resulting pull request as usual. They implement:
- what the Finance Hub needs from the platform ([05-integration-spec.md](05-integration-spec.md));
- what monthly invoicing needs ([06-monthly-invoicing.md](06-monthly-invoicing.md)).

Copy both documents into the `caredin` repository (for example under `docs/finance-hub/`) before running the prompts: each prompt refers to them.

| # | Prompt | Depends on | Size |
|---|---|---|---|
| 1 | Invoicing fixes found in the audit | None | Small |
| 2 | Institution references (PO, cost center) and billing address | 1 | Small |
| 3 | Finance integration API (phase B): key, read API, payment write-back | 1 | Medium |
| 4 | Monthly e-invoice (UBL / Peppol) | 2 | Medium |
| 5 | Finance events (phase C): outbox and signed events | 3 | Medium |

Run them in this order, one pull request each. Every prompt asks Claude to stop and ask before anything that touches the production database or the legal texts.

---

## Prompt 1: Invoicing fixes found in the audit

```text
Context: an audit of the invoicing code found problems that must be fixed before the
platform exposes invoices to an external finance system. Read
docs/finance-hub/06-monthly-invoicing.md (sections 3 and 5) and COMPLIANCE.md first.
Follow the conventions of this repository: Dutch identifiers and comments, Prisma
migrations in prisma/migrations, tests in lib/__tests__ with Vitest.

Fix these five issues, each with a test that fails before the fix and passes after:

1. An invoice number must never be assigned before the professional's akkoord
   (art. 224 VAT directive, see the comment in app/api/declaraties/[id]/akkoord).
   Today GET /api/declaraties/[id]/factuur calls laadFactuurData
   (lib/factuurGenereren.ts), which assigns factuurNummer and factuurVervaltAt when
   they are empty. Make the download render a "CONCEPT" without a number when
   akkoordAt is null, as the preview already does, and only assign the number in the
   akkoord routes. Check the same for Verzamelfactuur.
2. The invoice date printed on a Declaratie and a Verzamelfactuur must be akkoordAt,
   not createdAt (lib/factuurGenereren.ts, lib/verzamelFactuurGenereren.ts), so it
   matches the factuuroverzicht export.
3. When a Verzamelfactuur is marked "betaald" (PATCH /api/verzamelfacturen/[id]), set
   betaaldAt, betaaldBevestigdDoor and status BETAALD on every underlying Declaratie in
   the same transaction, so the UBD export (app/api/employer/financieel) counts them.
4. Lines must not be added to a Declaratie that belongs to an issued Verzamelfactuur:
   in app/api/declaraties/[id]/regels, refuse with 409 when verzamelFactuurId is set
   and that Verzamelfactuur has akkoordAt. Also refuse when the Verzamelfactuur exists
   but is not issued yet, unless you recalculate its totaalBedrag in the same
   transaction; choose the simplest safe option and explain it in the PR.
5. app/admin/(beheer)/debiteuren/page.tsx computes incl. VAT with a hard-coded 1.21.
   Use the same CAREDIN_BTW_PERCENTAGE logic as lib/serviceFactuurGenereren.ts, via one
   shared helper.

Do not change invoice texts, legal wording or numbering formats. Run npm test and
npm run lint. Summarise in the PR what changed for professionals and institutions.
```

## Prompt 2: Institution references and billing address

```text
Context: institutions process invoices in their own ERP and need their own references
on every invoice. Read docs/finance-hub/06-monthly-invoicing.md, section 4.
Follow this repository's conventions (Dutch identifiers, Prisma migrations,
Vitest tests in lib/__tests__).

1. Add optional fields for the institution's references:
   - Employer: inkoopordernummer (default PO number), kostenplaats (default cost center),
     btwNummer.
   - Location: kostenplaats (overrides the employer's default for shifts there).
   - Shift: inkoopordernummer and kostenplaats, copied from location/employer when the
     shift is created and editable by the institution until the shift is filled.
   Add them to the institution's profile and location screens, and to POST/PATCH
   /api/v1/shifts (validate: max 64 characters, letters, digits, - _ / . and spaces).
2. Show the PO number and cost center on the professional's invoice PDF
   (lib/factuur.tsx) and on the factuuroverzicht CSV (lib/factuuroverzicht.ts):
   on the header when all lines share one value, per line otherwise.
3. Send professionals' invoices to the institution's billing address:
   lib/factuurVersturen.ts and lib/verzamelFactuurVersturen.ts use
   employer.user.email today. Use, in this order: the factoring company (unchanged),
   Employer.billingEmail, then the login e-mail. Keep the existing dedupe on
   factuurVerzondenAan.
4. Write a migration with no data loss and a backfill that leaves all new fields empty.

Ask before changing anything in the onboarding flow. Run npm test and npm run lint.
```

## Prompt 3: Finance integration API (phase B)

```text
Context: CaredIn's Finance Hub must read invoices from the platform and report back
payments of CaredIn's own service invoices. Implement phase B of
docs/finance-hub/05-integration-spec.md exactly (sections 4 to 7 and 11). Read the
whole specification first, then lib/apiAuth.ts, lib/webhook.ts, lib/cron-auth.ts,
lib/audit.ts, lib/admin-paginering.ts and app/api/v1 to reuse their patterns.
Follow this repository's conventions (Dutch identifiers where the code uses them,
Prisma migrations, Vitest tests in lib/__tests__).

Deliver:
1. Prisma: model IntegrationKey (spec 4.1); updatedAt on ServiceFactuur and
   Verzamelfactuur with a backfill updatedAt = createdAt; betaalReferentie on
   ServiceFactuur; bedragCents, valuta and orderId on CreditTransactie, filled from the
   Apple and Google purchase routes from now on.
2. lib/integrationAuth.ts: authenticateIntegrationKey(req, scope) with SHA-256 key
   hashes, scopes finance:read and finance:payments:write, optional IP allowlist
   (x-forwarded-for), revokedAt, lastUsedAt, constant-time comparisons, and a
   writeAudit entry INTEGRATION_CALL per request. 401 without or with a bad key,
   403 for a missing scope or IP.
3. Admin screen to create (shown once), list and revoke integration keys.
4. Read endpoints under /api/v1/finance: service-invoices, professional-invoices,
   employers, credit-transactions, with the fields, conventions and cursor pagination
   of spec 6. Exclude test accounts (Employer.isTestAccount, kvk starting with
   "test_"). Never return IBAN, e-mail of professionals, BIG/SKJ, VOG or identity data.
   For professional invoices, number is null until akkoordAt is set.
5. POST and DELETE /api/v1/finance/service-invoices/{number}/payment as in spec 7:
   idempotent on bank_reference, 409 ALREADY_PAID, 422 AMOUNT_MISMATCH, sets
   betaaldAt, betaaldGeregistreerdDoor = "ERP", betaalReferentie, incassoNodig = false,
   writes SERVICEFACTUUR_BETAALD_ERP. DELETE only undoes payments set by the ERP.
   There must be NO write endpoint for Declaratie or Verzamelfactuur: CaredIn never
   handles professionals' money (terms art. 4.6). Add a test that proves it.
6. Rate limit 120 requests per minute per key, 429 with Retry-After.
7. Tests: authentication and scopes, field lists (snapshot of one object per
   endpoint), pagination with equal updatedAt values, test accounts excluded,
   payment idempotency and both error cases, DELETE rules.
8. Short developer documentation in docs/finance-hub/api.md with curl examples.

Do not touch the existing /api/v1 endpoints or the ApiKey model. Ask before running
any migration against a real database. Run npm test and npm run lint.
```

## Prompt 4: Monthly e-invoice (UBL / Peppol)

```text
Context: institutions want one invoice per professional per month that their ERP can
import and check line by line. The platform already bundles declarations into a
Verzamelfactuur (lib/verzamelfactuur-bundelen.ts). Read
docs/finance-hub/06-monthly-invoicing.md first. Prompts 1 and 2 are merged.
Follow this repository's conventions.

1. lib/ubl/factuurUbl.ts: build a UBL 2.1 invoice compliant with Peppol BIS Billing
   3.0 (CustomizationID urn:cen.eu:en16931:2017#compliant#urn:fdc:peppol.eu:2017:poacc:billing:3.0)
   for an issued Declaratie and for an issued Verzamelfactuur:
   - header: ID = factuurNummer, IssueDate = akkoordAt, DueDate = factuurVervaltAt,
     InvoicePeriod, OrderReference = inkoopordernummer, BuyerReference and
     AccountingCost = kostenplaats, supplier = the professional (handelsnaam, KvK with
     schemeID 0106, IBAN in PaymentMeans code 58), customer = the institution (name,
     KvK, btwNummer when known);
   - one InvoiceLine per DeclaratieRegel: InvoicedQuantity with unitCode HUR for hours,
     Price, LineExtensionAmount, InvoicePeriod = the line's date, AccountingCost,
     Item/Name and Item/SellersItemIdentification = the shift id, a Note for the night
     surcharge;
   - VAT: category E with TaxExemptionReason when btwVrijgesteld, otherwise category S
     at the professional's rate;
   - never build a UBL for anything without akkoordAt.
2. Download routes next to the existing PDF routes, available to the institution and
   to the professional, and attach the UBL to the invoice e-mails next to the PDF.
3. Tests: a Verzamelfactuur with day and night shifts produces a valid document
   (totals equal the sum of lines, one line per regel, exemption reason present);
   check it with a Peppol BIS 3 validator if one is available offline, otherwise
   assert the required elements. Add the generated sample to the PR.
4. Mention in the PR what remains for sending through a Peppol access point (out of
   scope here).

Do not change the PDF layout or the numbering. Run npm test and npm run lint.
```

## Prompt 5: Finance events (phase C)

```text
Context: implement phase C of docs/finance-hub/05-integration-spec.md (section 8).
Prompt 3 is merged. Read lib/webhook.ts and the GitHub Actions workflows that call
/api/cron/* (for example .github/workflows/pre-shift-aanwezig.yml) first.

1. Prisma model IntegrationEvent (spec 8.1) and a helper that writes an event in the
   same Prisma transaction as the change it reports.
2. Emit the events of spec 8.3 at the places listed there, with the minimal payloads
   given (ids and numbers only, no personal data).
3. /api/cron/integration-events, protected by isValidCronRequest: send pending events
   to INTEGRATION_EVENTS_URL with the headers of spec 8.2 (signature
   t=<unix>,v1=<hex HMAC-SHA256(secret, t + "." + body)>, secret
   INTEGRATION_EVENTS_SECRET), retry with the backoff of spec 8.1, stop after 10
   attempts and alert through ALERT_WEBHOOK_URL. Add a GitHub Actions workflow that
   calls it every 5 minutes, modelled on the existing ones, without "|| true" so
   failures are visible.
4. Tests: event written in the same transaction (rolled back together), signature
   format, retry schedule, no delivery when the URL is not configured.

Ask before adding the workflow's secrets. Run npm test and npm run lint.
```
