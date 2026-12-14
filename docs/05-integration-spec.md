# CaredIn ↔ Finance Hub: integration specification

| | |
|---|---|
| **Status** | Draft for review by the CaredIn product team |
| **Version** | 0.1, 14 December 2026 |
| **Based on** | `Eliasje0495/caredin` at commit `578a9df` (5 Dec 2026) and the Finance Hub POC (`redaboutaa-sketch/caredin_erp`) |
| **Replaces** | The CSV exchange in [03-interface-caredin.md](03-interface-caredin.md) |

## 1. Purpose

Connect the CaredIn platform to the Finance Hub (the invoice-management ERP) so that:
1. the Finance Hub receives CaredIn's invoices without manual exports;
2. payments that the Finance Hub finds on CaredIn's bank statement are marked as paid on the platform. This replaces the manual "betaald" button on `/admin/debiteuren`;
3. the Finance Hub can later be told about invoice events as they happen.

The specification reuses what the platform already has: the API key pattern of `/api/v1`, the HMAC signature of `lib/webhook.ts`, the constant-time secret check of `lib/cron-auth.ts`, `writeAudit`, and the scheduled jobs.

## 2. Principles

1. **The platform stays the source of truth for invoices.** The Finance Hub never creates, numbers or changes a platform invoice.
2. **The Finance Hub is the source of truth for payments of CaredIn's own invoices only**, that is `ServiceFactuur`: money that reaches CaredIn's bank account.
3. **Professionals' invoices (`Declaratie`, `Verzamelfactuur`) are read-only for the Finance Hub.** CaredIn never collects, holds or pays this money (terms art. 4.6, Wet DBA). No endpoint may write a payment on them.
4. **Data minimisation.** The Finance Hub receives what finance needs: no BIG or SKJ numbers, VOG, selfies, identity data, or professionals' IBANs or e-mail addresses.
5. **Test accounts never leave the platform**: `Employer.isTestAccount`, and KvK numbers starting with `test_`.
6. **Every call is authenticated, scoped, logged and repeatable without side effects.**

## 3. Overview

```mermaid
sequenceDiagram
  participant P as CaredIn platform
  participant F as Finance Hub
  participant B as Bank
  F->>P: GET /api/v1/finance/* ?updated_since (every 15 min)
  P-->>F: invoices, employers, credit transactions
  B->>F: CAMT.053 statement
  F->>F: match payment to CS invoice
  F->>P: POST /service-invoices/{nummer}/payment
  P->>P: betaaldAt set, dunning stops, audit
  Note over P,F: Phase C
  P-)F: POST event (signed), e.g. service_invoice.created
```

| Phase | Platform work | Finance Hub work | Result |
|---|---|---|---|
| **A (today)** | None | CSV import (exists in the POC) | Manual exports |
| **B** | Integration key, read API, payment write-back, `updatedAt` fields | Pull connector, payment push | Manual "paid" ticking disappears |
| **C** | Event outbox and signed events | Event receiver | Near real-time |

## 4. Authentication and authorisation

### 4.1 Integration key
Today's `ApiKey` belongs to one `Employer` (`lib/apiAuth.ts`). The Finance Hub needs platform-wide access, so we add a separate model rather than overloading that one:

```prisma
model IntegrationKey {
  id         String    @id @default(cuid())
  name       String                 // "Finance Hub production"
  keyHash    String    @unique      // SHA-256 of the key, as ApiKey
  keyPrefix  String                 // "cin_live_ab12" for display
  scopes     String[]               // ["finance:read", "finance:payments:write"]
  allowedIps String[]  @default([]) // empty = any
  lastUsedAt DateTime?
  revokedAt  DateTime?
  createdAt  DateTime  @default(now())
  createdBy  String                 // admin user id

  @@map("integration_keys")
}
```

- **Header:** `Authorization: Bearer cin_live_<32 random bytes, base64url>`. The platform stores only the hash, as for `ApiKey`.
- **Scopes:** `finance:read` covers all `GET` endpoints. `finance:payments:write` covers only the payment endpoints.
- **IP allowlist:** the Finance Hub demo server is `76.13.44.177`. Vercel passes the client address in `x-forwarded-for`.
- **Rotation:** two keys can be active at once. Create the new key, deploy it in the Finance Hub, then set `revokedAt` on the old one.
- **Creation:** in the admin area only, shown once in plain text.

A helper `authenticateIntegrationKey(req, scope)` next to `authenticateApiKey` returns the key or a `401` / `403`. Every request writes `writeAudit({ action: "INTEGRATION_CALL", meta: { key: keyPrefix, path, status } })`, plus a specific audit entry for writes.

### 4.2 Limits
- At most 120 requests per minute per key. Above that: `429` with `Retry-After`.
- Responses never contain the key, and logs never contain request bodies with personal data.

## 5. Prerequisite changes in the platform schema

| Model | Change | Why |
|---|---|---|
| `ServiceFactuur` | `updatedAt DateTime @updatedAt` | Incremental sync (`updated_since`). The model has only `createdAt` today. |
| `ServiceFactuur` | `betaalReferentie String?` | The bank reference of the matching transaction, for the audit trail |
| `Verzamelfactuur` | `updatedAt DateTime @updatedAt` | Incremental sync |
| `CreditTransactie` | `bedragCents Int?`, `valuta String?`, `orderId String?` | The euro amount and the store order id are not stored today (the Google `orderId` is read and discarded), so app-store payouts cannot be reconciled |
| new | `IntegrationKey` (§4) and, in phase C, `IntegrationEvent` (§8) | |

Migrations go through `prisma/migrations` and the existing **Database-migraties** workflow. A backfill sets `updatedAt = createdAt` for existing rows.

## 6. Read API (phase B)

### 6.1 Conventions
- **Base path:** `/api/v1/finance`. JSON, UTF-8.
- **Amounts:** decimal strings in euros with two decimals (`"304.50"`), as Prisma `Decimal` serialises them. Never floats.
- **Dates:** ISO 8601 in UTC (`2026-12-14T09:30:00.000Z`). Date-only fields are `YYYY-MM-DD` in Europe/Amsterdam.
- **Incremental sync:** `?updated_since=<ISO date-time>&limit=<1..200, default 100>&cursor=<opaque>`.
  - Ordering is by `(updatedAt, id)`.
  - The response is `{ "data": [...], "next_cursor": "..." | null }`.
  - The Finance Hub stores the highest `updatedAt` it processed and asks again with an overlap of 5 minutes; duplicates are expected and harmless.
- **Errors:** `{ "error": { "code": "...", "message": "..." } }` with `400`, `401`, `403`, `404`, `409`, `422` or `429`.

### 6.2 `GET /service-invoices`
CaredIn's platform-fee invoices.

| Field | Source |
|---|---|
| `id` | `ServiceFactuur.id` |
| `number` | `factuurNummer` (`CS2026-0001`) |
| `type` | `PER_DECLARATIE` if `declaratieId` is set, otherwise `PERIOD` |
| `period` | `{ kind, start, end, transition }` from `periode`, `periodeStart`, `periodeEinde`, `periodeIsOvergang`, or `null` |
| `issue_date` | `createdAt` (the date printed on the invoice) |
| `due_date` | `createdAt + 30 days` (as in `lib/debiteuren.ts`) |
| `hours` | `uren` |
| `amount_excl_vat` | `bedrag` |
| `vat_rate` | `CAREDIN_BTW_PERCENTAGE` at the time of the call (default 21) |
| `vat_amount`, `amount_incl_vat` | Computed exactly as `lib/serviceFactuur.tsx` renders them |
| `employer_id` | `employerId` |
| `sent_at`, `sent_to` | `verzondenOp`, `verzondenAan` |
| `paid_at`, `paid_registered_by` | `betaaldAt`, `betaaldGeregistreerdDoor` |
| `dunning` | `{ reminder_at, notice_at, final_notice_at, collection_needed }` from `herinneringAt`, `aanmaningAt`, `veertienDagenBriefAt`, `incassoNodig` |
| `declaration_ids` | Linked `Declaratie` ids (single or period invoice) |
| `updated_at` | `updatedAt` |

Since the VAT rate is not stored per invoice, a rate change would alter old invoices in the response. We recommend storing `btwPercentage` on `ServiceFactuur` at creation time (open question Q2).

### 6.3 `GET /professional-invoices`
A read-only view of the professionals' invoices. It feeds the Finance Hub's monitor of late payers.

| Field | Source |
|---|---|
| `id` | `Declaratie.id` or `Verzamelfactuur.id` |
| `kind` | `DECLARATIE` or `VERZAMELFACTUUR` |
| `number` | `factuurNummer`; **`null` until the professional's akkoord** (art. 224 VAT directive) |
| `issued` | `akkoordAt !== null` |
| `status` | `DeclaratieStatus` (for a `Verzamelfactuur`: `ISSUED` or `PAID`) |
| `amount` | `totaalBedrag` |
| `submitted_at`, `approved_at`, `auto_approved` | `ingediendAt`, `goedgekeurdAt`, `autoGoedgekeurd` |
| `issued_at`, `due_date`, `sent_at` | `akkoordAt`, `factuurVervaltAt`, `factuurVerzondenOp` |
| `paid_at`, `paid_confirmed_by` | `betaaldAt`, `betaaldBevestigdDoor` (`EMPLOYER` or `ZZPER`) |
| `receipt_confirmed_at`, `receipt_problem_at`, `collection_needed` | `ontvangstBevestigdAt`, `ontvangstProbleemGemeldAt`, `incassoNodig` |
| `factored_to` | `overgedragenAan` (company name only, no e-mail) |
| `professional` | `{ id, display_name, trade_name, kvk }` from `User.name`, `WorkerProfile.handelsnaam`, `WorkerProfile.kvkNumber` |
| `employer_id` | `employerId` |
| `bundle_id` | `verzamelFactuurId` for a declaration inside a bundled invoice |
| `updated_at` | `updatedAt` |

Not exposed: IBAN, e-mail, address, `btwNummer`, BIG, SKJ, the invoice lines' free text, and the PDF.

### 6.4 `GET /employers`
`id`, `company_name`, `kvk`, `address`, `postal_code`, `city`, `billing_email`, `billing_contact` (`facturatieContactNaam`, `facturatieContactEmail`), `service_invoice_period`, `updated_at`. Test accounts are excluded.

### 6.5 `GET /credit-transactions`
`id`, `employer_id`, `created_at`, `type` (`AANKOOP`, `BESTEDING` or `TERUGBOEKING`), `credits` (`delta`), `product`, `store` (`GOOGLE_PLAY` or `APPLE`), `store_ref`, and, once §5 is done, `amount` and `order_id`. Purchases with a store reference let the Finance Hub reconcile the store payouts.

## 7. Payment write-back (phase B)

### 7.1 `POST /service-invoices/{number}/payment`
Scope `finance:payments:write`. Called by the Finance Hub after it matched a bank transaction to a CS invoice.

```json
{
  "paid_at": "2026-12-14",
  "amount": "363.00",
  "bank_reference": "ING-20261214-01/NTRY-17",
  "counterparty_name": "ZORGGROEP DE LINDE",
  "source": "BANK"
}
```

Behaviour:
1. Find the `ServiceFactuur` by `factuurNummer`. If none: `404`.
2. **Already paid:**
   - with the same `bank_reference`: `200` with the current state, and nothing changes;
   - with a different reference: `409` with `ALREADY_PAID`.
3. **`amount` differs from the amount incl. VAT:** `422` with `AMOUNT_MISMATCH`. Partial payments stay in the Finance Hub's review queue until the platform supports them (open question Q3).
4. **Otherwise, in one transaction:**
   - set `betaaldAt = paid_at`, `betaaldGeregistreerdDoor = "ERP"` and `betaalReferentie = bank_reference`;
   - set `incassoNodig = false`;
   - write `writeAudit({ action: "SERVICEFACTUUR_BETAALD_ERP", entityId, meta: { amount, bank_reference } })`.
5. **Response `200`:** the invoice, in the §6.2 format.

Effect on the platform: `lib/debiteuren.ts` already derives the dunning phase from `betaaldAt`, so reminders stop with no other change.

### 7.2 `DELETE /service-invoices/{number}/payment`
Undoes a wrong match, but only when `betaaldGeregistreerdDoor = "ERP"`; otherwise it returns `409`. It clears `betaaldAt` and `betaalReferentie`, and writes an audit entry.

### 7.3 What is deliberately missing
- No write endpoint for `Declaratie` or `Verzamelfactuur` (principle 3).
- No creation or change of invoices.

## 8. Events (phase C)

### 8.1 Why an outbox
`dispatchWebhook` in `lib/webhook.ts` sends during the user's request, with no retry. Today only `shift.applied` and `shift.filled` are actually emitted; `worker.checkin`, `worker.checkout` and `hours.approved` are declared but never sent. For finance events we need guaranteed delivery, so each event is written in the same database transaction as the change it reports:

```prisma
model IntegrationEvent {
  id          String    @id @default(cuid())   // also the idempotency key for the receiver
  type        String                           // "service_invoice.created"
  entityId    String
  payload     Json
  createdAt   DateTime  @default(now())
  attempts    Int       @default(0)
  nextAttempt DateTime  @default(now())
  deliveredAt DateTime?
  lastError   String?

  @@index([deliveredAt, nextAttempt])
  @@map("integration_events")
}
```

A job, `/api/cron/integration-events`, protected by `isValidCronRequest` like the other jobs, sends pending events. It runs every 5 minutes through a GitHub Actions workflow, as `pre-shift-aanwezig.yml` does.
- **Retries:** after 1, 5 and 30 minutes, then 2, 6 and 24 hours.
- **After 10 failed attempts:** the event stops and an admin alert is sent (`ALERT_WEBHOOK_URL`).

### 8.2 Delivery
`POST https://<finance hub>/api/integrations/caredin/events`, with these headers:

```
Content-Type: application/json
X-CaredIn-Event: service_invoice.created
X-CaredIn-Event-Id: <IntegrationEvent.id>
X-CaredIn-Signature: t=1765701600,v1=<hex HMAC-SHA256(secret, t + "." + body)>
```

- The timestamp prevents replays: the receiver rejects anything older than 5 minutes.
- The receiver must compare signatures in constant time, as `lib/cron-auth.ts` does.
- Any `2xx` means delivered. Events can arrive twice or out of order: the receiver de-duplicates on the event id and then fetches the current state through the read API. The payload is only a notification.

### 8.3 Event types and where to emit them

| Event | Emit in | Payload |
|---|---|---|
| `service_invoice.created` | `lib/serviceFactuurGenereren.ts` (per declaration) and `lib/serviceFactuurPeriode.ts` (period) after `serviceFactuur.create` | `{ id, number }` |
| `service_invoice.sent` | `lib/serviceFactuurVersturen.ts`, `verstuurPeriodeFactuur` | `{ id, number }` |
| `service_invoice.paid` | `/api/admin/debiteuren/[id]` (manual) and §7.1 | `{ id, number, paid_at, registered_by }` |
| `professional_invoice.issued` | `/api/declaraties/[id]/akkoord`, `/api/verzamelfacturen/[id]/akkoord` | `{ id, kind, number }` |
| `professional_invoice.paid_declared` | `PATCH /api/declaraties/[id]` and `/api/verzamelfacturen/[id]`, action `betaald` | `{ id, kind, confirmed_by }` |
| `professional_invoice.collection_needed` | `/api/cron/declaratie-herinnering` when it sets `incassoNodig` | `{ id, kind }` |
| `credit.purchased`, `credit.refunded` | `/api/credits/purchase/{apple,google}`, `lib/credits-terugboeking.ts` | `{ id, employer_id, store }` |

## 9. Finance Hub side

| Part | Behaviour |
|---|---|
| Pull connector | A job every 15 minutes calls §6 with `updated_since` and upserts into `ar_invoices`, `zzp_invoices` and the employers (same mapping as today's CSV import) |
| Payment push | After a bank line is booked against a CS invoice, call §7.1. A failure keeps the payment in a retry queue, visible on the bank screen |
| Event receiver | `POST /api/integrations/caredin/events`: verify the signature, de-duplicate on the event id, start a targeted pull |
| Secrets | `CAREDIN_API_KEY` and `CAREDIN_WEBHOOK_SECRET` in the server's `.env`, never in the repository |
| Monitoring | Last successful sync and failed calls shown on the dashboard; alert if no sync for 1 hour |

## 10. Security and privacy
- **Transport:** TLS only. Calls go from the Finance Hub to `caredin.nl`, and events from the platform to the Finance Hub's HTTPS address.
- **Hosting of real data:** as long as the Finance Hub runs on a third-party VPS, CaredIn needs a processor agreement (art. 28 GDPR) with the host before any real data flows. It should also be added to CaredIn's processing register. Demo data only until then.
- **Least privilege:** the read key cannot write, and the write scope covers only CS invoice payments.
- **Audit on both sides:** the platform's `AuditLog` and the Finance Hub's audit trail record every call and every change.
- **Revocation:** revoking the key or deleting the event endpoint stops the integration at once, with no impact on the platform.

## 11. Testing and rollout
1. **Preview first:** an integration key on a Vercel preview deployment with seed data, and the Finance Hub demo server pointing at it.
2. **Contract tests on both sides:**
   - field names, types and pagination;
   - test accounts excluded;
   - payment idempotency (same reference twice), `409` and `422` cases;
   - signature check and timestamp window.
3. **Shadow run in production for 2 to 4 weeks:**
   - read API only, no write scope;
   - the Finance Hub proposes payments and finance compares them with the manual ticking.
4. **Write scope enabled.** The admin button stays as a fallback, and every payment set by the ERP is visible as such (`betaaldGeregistreerdDoor = "ERP"`).
5. **Phase C** once phase B has run cleanly for a month.

### Acceptance criteria for phase B
- Every CS invoice created on the platform is in the Finance Hub within 15 minutes.
- A CS invoice matched on the bank is shown as paid on `/admin/debiteuren` within one sync cycle, and reminders stop.
- Repeating any call changes nothing.
- No test-account data and no field outside §6 appears in the Finance Hub.

## 12. Indicative effort
To confirm with the product team.

| Work | Platform | Finance Hub |
|---|---|---|
| Phase B: key, 4 read endpoints, payment endpoints, migrations, tests | about 4 to 6 days | about 3 to 4 days |
| Phase C: outbox, job, 9 emission points, receiver | about 4 to 5 days | about 2 days |

## 13. Open questions
- **Q1.** Which environment and host for the production Finance Hub? This decides the processor agreement (§10) and the IP allowlist.
- **Q2.** Should `ServiceFactuur` store its VAT rate and VAT amount at creation, so that a later rate change does not alter issued invoices?
- **Q3.** Should the platform support partial payments of CS invoices, or do they stay a finance-only matter?
- **Q4.** Should `/admin/debiteuren` keep its manual button once the ERP write-back is live, or become read-only for invoices from 7 Oct 2026 onwards?
- **Q5.** Should the related fixes from the audit be planned in the same release? In particular, the invoice number given before akkoord (A2) and a bundled invoice not marking its declarations as paid (A4) change what the read API returns.
