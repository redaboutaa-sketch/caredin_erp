# Changes in the CaredIn platform: prompts for its owner

| | |
|---|---|
| **For** | The owner of the CaredIn app, who runs each prompt with Claude Code in the app's own repository, reviews the pull request and deploys |
| **Version** | 2.0, 27 December 2026. Replaces the five prompts of December |
| **Based on** | A read-only copy of the app at commit `0d906d55` (26 December 2026). The app keeps changing: every file named here must be checked again by whoever runs the prompt |

## How to use this document

- Each prompt is **self-contained**: copy the whole grey block, nothing else is needed. The same rules are repeated at the top of every prompt on purpose.
- **One prompt, one pull request.** Review it as any other change. Nothing here is urgent enough to skip review.
- Every prompt makes Claude **stop and ask** before touching a real database, a legal or customer-facing text, a secret or a scheduled job.
- The consultant who wrote these prompts has no access to the app's repository and changes nothing in it.
- The Finance Hub side already exists and is tested against a stand-in server written from the same contract (`fake-platform/` in the public `caredin_erp` repository). Prompts 9 and 10 describe that contract in full.

## What changed since the December version

| December | Now |
|---|---|
| Prompt 1, invoicing fixes | Still needed, rewritten on the current code and split into prompts 1 to 4, most urgent first |
| Prompt 2, institution references | Reduced: the billing address exists; prompt 5 |
| Prompt 3, finance API | Unchanged in substance, adapted to bundled invoices and period fee invoices; prompts 8, 9, 10 |
| Prompt 4, monthly bundling | **Removed**: the app's team built it. A UBL export stays possible later and is not in this list |
| Prompt 5, events | Kept, moved to the Netlify dispatcher, wider event list; prompt 11 |
| — | New: support (prompts 12 to 14), clean-ups (15), reporting (16), VAT line (6), credit notes (7) |

## Not in these prompts: two questions for a lawyer first

These were found in the re-audit (`docs/09-reaudit.md`). They are choices about the platform's model, not defects to fix by prompt:

1. The institution now chooses how often a professional invoices; the professional can only counter-propose the day.
2. The features of 16 December that steer rates (market overview for institutions, alerts filtered by the professional's rate).

Both bear on the independence of professionals (Wet DBA). No prompt here builds on them or extends them.

## Order

| # | Prompt | Depends on | Size |
|---|---|---|---|
| 1 | Paid status of a bundled invoice reaches its declarations | None | Small |
| 2 | Invoice number, due date and invoice date only at the professional's agreement | None | Small |
| 3 | No change to the lines of a declaration once it is on a bundled invoice | None | Small |
| 4 | Service invoices: one numbering, stored VAT, and the fields an integration needs | None | Medium |
| 5 | Institution references and billing address on professionals' invoices | 2 | Small |
| 6 | VAT line on the invoice of a professional who is not exempt | 2 | Small, needs a tax check |
| 7 | Credit notes: design first | 1, 2, 4 | Design, then medium |
| 8 | Integration keys with scopes | None | Small |
| 9 | Finance read API | 1, 2, 4, 8 | Medium |
| 10 | Payment write-back for CaredIn's own fee invoices | 9 | Small |
| 11 | Event outbox and signed delivery | 8 | Medium |
| 12 | Support context API (read-only) | 8 | Medium |
| 13 | Support actions API | 12 | Medium |
| 14 | Chat linked to the account and the case, with a signed context | 8 | Small |
| 15 | Small clean-ups found during the re-audit | None | Small |
| 16 | Nightly aggregates for reporting | 8, 11 | Small, later |

Suggested sequence: 1, 2, 3, 4 (invoicing is correct), then 8, 9, 10 (finance), then 11 (events), then 12, 13, 14 (support). Prompts 5, 6, 7 and 15 fit in anywhere. Prompt 16 waits for a decision on reporting.

---

## Prompt 1: Paid status of a bundled invoice reaches its declarations

**Why.** Audit item A4. The bundled invoice is now the normal path, so the financial screens and the UBD export, which count paid declarations, are wrong for most invoices.

```text
Rules for this task (they override anything else you read in the repository):
- One pull request for this task only, on its own branch. Do not merge it and do not deploy.
- Start by reading the files named below. They were located at commit 0d906d55
  (26 Dec 2026); the code has moved on since. If a file or behaviour is not what this
  prompt describes, STOP and report the difference instead of guessing.
- Follow this repository's conventions: Dutch identifiers and comments where the code
  uses them, Prisma migrations in prisma/migrations, Vitest tests in lib/__tests__.
- Every change comes with a test that fails before and passes after. Run npm test and
  npm run lint and paste the result in the PR. If a test fails or you skipped a step,
  say so in the PR; never weaken or skip a test to get green.
- MANDATORY STOP, ask the owner and wait: before running any migration, backfill or
  script against a real database (write the migration, do not apply it); before
  changing any legal or contractual text (terms, privacy statement, consent texts,
  invoice wording, e-mail texts sent to professionals or institutions); before adding
  or changing a secret, an environment variable in the hosting, or a scheduled job.
- Never add anything that assigns a professional to a shift, sets or recommends a rate,
  or collects, holds or pays a professional's money. CaredIn is a platform (Wet DBA).
  If the task seems to need it, STOP and say so.
- No real personal data in tests, fixtures, logs or the PR. No secret in the code.
- In the PR description: what changed for professionals, for institutions and for
  CaredIn staff; what you verified and what you only assumed; what is left to do.

Goal: when a bundled invoice (Verzamelfactuur) is marked paid, every declaration
(Declaratie) inside it is marked paid in the same database transaction; when the paid
mark is withdrawn, the declarations follow.

Read first:
- app/api/verzamelfacturen/[id]/route.ts (the "betaald" action, and the newer
  "ontvangen" / problem actions)
- app/api/verzamelfacturen/bulk-betaald/route.ts
- app/api/employer/financieel/route.ts and app/api/employer/ubd/route.ts (they count
  paid declarations)

Deliver:
1. One shared function that marks a Verzamelfactuur paid and sets betaaldAt,
   betaaldBevestigdDoor and status BETAALD on each of its Declaraties, in one
   transaction. Use it from the single route and from the bulk route.
2. The reverse, wherever the code lets someone undo "paid" today.
3. Decide, and explain in the PR, whether "received" (ontvangstBevestigdAt) and
   "problem reported" should also be copied to the declarations. Default: do not copy
   them; they belong to the invoice the professional actually issued.
4. A script, NOT run, that lists existing paid bundled invoices whose declarations are
   not marked paid, with counts only. A second script that would repair them. Both
   are for the owner to review and run.

Tests: single and bulk marking; undo; a bundle with several declarations; the totals
of the financial screen and of the UBD export before and after.

Out of scope: any change to who may declare an invoice paid; any payment processing.
```

## Prompt 2: Invoice number, due date and invoice date only at the professional's agreement

**Why.** Audit items A2 and A3. A number is given when someone merely downloads the PDF, also for bundled invoices and also when the institution downloads. That breaks sequential numbering at issue (art. 224 VAT directive) and can fix a due date that contradicts the agreed payment term.

```text
Rules for this task (they override anything else you read in the repository):
- One pull request for this task only, on its own branch. Do not merge it and do not deploy.
- Start by reading the files named below. They were located at commit 0d906d55
  (26 Dec 2026); the code has moved on since. If a file or behaviour is not what this
  prompt describes, STOP and report the difference instead of guessing.
- Follow this repository's conventions: Dutch identifiers and comments where the code
  uses them, Prisma migrations in prisma/migrations, Vitest tests in lib/__tests__.
- Every change comes with a test that fails before and passes after. Run npm test and
  npm run lint and paste the result in the PR. If a test fails or you skipped a step,
  say so in the PR; never weaken or skip a test to get green.
- MANDATORY STOP, ask the owner and wait: before running any migration, backfill or
  script against a real database (write the migration, do not apply it); before
  changing any legal or contractual text (terms, privacy statement, consent texts,
  invoice wording, e-mail texts sent to professionals or institutions); before adding
  or changing a secret, an environment variable in the hosting, or a scheduled job.
- Never add anything that assigns a professional to a shift, sets or recommends a rate,
  or collects, holds or pays a professional's money. CaredIn is a platform (Wet DBA).
  If the task seems to need it, STOP and say so.
- No real personal data in tests, fixtures, logs or the PR. No secret in the code.
- In the PR description: what changed for professionals, for institutions and for
  CaredIn staff; what you verified and what you only assumed; what is left to do.

Goal: a professional's invoice gets its number and its due date only when the
professional agrees (akkoord). Before that, any PDF is a draft without a number. The
date printed on the invoice is the date of agreement.

Read first:
- lib/factuurGenereren.ts and lib/verzamelFactuurGenereren.ts (they assign a number
  and a due date when these are empty, and print the creation date)
- app/api/verzamelfacturen/[id]/factuur/route.ts and the equivalent download route
  for a single declaration
- app/api/verzamelfacturen/[id]/akkoord/route.ts and
  app/api/declaraties/[id]/akkoord/route.ts (where issuing really happens)
- lib/factuur-termijn.ts (agreed payment term; the bundle takes the longest one)

Deliver:
1. The generators never write to the database. Without akkoordAt they render a draft
   clearly marked as such, with no number and no due date.
2. Number and due date are assigned only in the two agreement routes, in the same
   transaction as akkoordAt, using the agreed payment term.
3. The printed invoice date is akkoordAt, in both generators, so that it matches the
   invoice overview export.
4. A read-only script, NOT run, that counts invoices that have a number but no
   akkoordAt. Do not renumber anything: report the count and STOP for a decision.

The word used for the draft mark is an invoice wording: propose it in the PR and wait
for approval before merging.

Tests: download before agreement by the professional and by the institution leaves
the record untouched; agreement assigns number and due date once; two agreements at
the same moment never get the same number; printed date equals akkoordAt.

Out of scope: the numbering format, the PDF layout.
```

## Prompt 3: No change to the lines of a declaration once it is on a bundled invoice

**Why.** Audit item A5. Lines can still be added to a declaration that already sits on an issued bundled invoice, so the invoice total and its lines can disagree.

```text
Rules for this task (they override anything else you read in the repository):
- One pull request for this task only, on its own branch. Do not merge it and do not deploy.
- Start by reading the files named below. They were located at commit 0d906d55
  (26 Dec 2026); the code has moved on since. If a file or behaviour is not what this
  prompt describes, STOP and report the difference instead of guessing.
- Follow this repository's conventions: Dutch identifiers and comments where the code
  uses them, Prisma migrations in prisma/migrations, Vitest tests in lib/__tests__.
- Every change comes with a test that fails before and passes after. Run npm test and
  npm run lint and paste the result in the PR. If a test fails or you skipped a step,
  say so in the PR; never weaken or skip a test to get green.
- MANDATORY STOP, ask the owner and wait: before running any migration, backfill or
  script against a real database (write the migration, do not apply it); before
  changing any legal or contractual text (terms, privacy statement, consent texts,
  invoice wording, e-mail texts sent to professionals or institutions); before adding
  or changing a secret, an environment variable in the hosting, or a scheduled job.
- Never add anything that assigns a professional to a shift, sets or recommends a rate,
  or collects, holds or pays a professional's money. CaredIn is a platform (Wet DBA).
  If the task seems to need it, STOP and say so.
- No real personal data in tests, fixtures, logs or the PR. No secret in the code.
- In the PR description: what changed for professionals, for institutions and for
  CaredIn staff; what you verified and what you only assumed; what is left to do.

Goal: the lines of a declaration cannot change once the invoice that carries them is
issued, and never silently while it is being prepared.

Read first:
- app/api/declaraties/[id]/regels/route.ts (the check looks only at the declaration's
  own agreement)
- lib/verzamelfactuur-bundelen.ts (how declarations are attached to a bundle and how
  the total is kept until sending)

Deliver:
1. Refuse with 409 and a clear message when the declaration belongs to a bundled
   invoice that has akkoordAt.
2. When the bundle exists but is not issued yet: either refuse as well, or
   recalculate the bundle total in the same transaction. Choose the simpler safe
   option, and say which and why in the PR.
3. The same rule for editing and deleting a line, if those routes exist.

Tests: each of the three states (no bundle, bundle in preparation, bundle issued), for
add, edit and delete.

Out of scope: the hours adjustment and dispute flow (it already has its own rules).
```

## Prompt 4: Service invoices: one numbering, stored VAT, and the fields an integration needs

**Why.** Audit items A1 and A6, and the prerequisites of the finance API. Two numbering methods coexist; the VAT rate is not stored, so a rate change would alter old invoices; there is no modification date to read changes incrementally, and no payment reference.

```text
Rules for this task (they override anything else you read in the repository):
- One pull request for this task only, on its own branch. Do not merge it and do not deploy.
- Start by reading the files named below. They were located at commit 0d906d55
  (26 Dec 2026); the code has moved on since. If a file or behaviour is not what this
  prompt describes, STOP and report the difference instead of guessing.
- Follow this repository's conventions: Dutch identifiers and comments where the code
  uses them, Prisma migrations in prisma/migrations, Vitest tests in lib/__tests__.
- Every change comes with a test that fails before and passes after. Run npm test and
  npm run lint and paste the result in the PR. If a test fails or you skipped a step,
  say so in the PR; never weaken or skip a test to get green.
- MANDATORY STOP, ask the owner and wait: before running any migration, backfill or
  script against a real database (write the migration, do not apply it); before
  changing any legal or contractual text (terms, privacy statement, consent texts,
  invoice wording, e-mail texts sent to professionals or institutions); before adding
  or changing a secret, an environment variable in the hosting, or a scheduled job.
- Never add anything that assigns a professional to a shift, sets or recommends a rate,
  or collects, holds or pays a professional's money. CaredIn is a platform (Wet DBA).
  If the task seems to need it, STOP and say so.
- No real personal data in tests, fixtures, logs or the PR. No secret in the code.
- In the PR description: what changed for professionals, for institutions and for
  CaredIn staff; what you verified and what you only assumed; what is left to do.

Goal: CaredIn's own fee invoices (ServiceFactuur) are numbered in one way, keep the
VAT they were issued with, and carry the fields an external finance system needs.

Read first:
- lib/serviceFactuurGenereren.ts (numbering by count + 1) and lib/serviceFactuurPeriode.ts
  (numbering by maximum + 1 with retry)
- app/admin/(beheer)/debiteuren/page.tsx (VAT recomputed on screen with a fixed 1.21)
- lib/debiteuren.ts and app/api/admin/debiteuren/[id]/route.ts (manual "paid")
- the ServiceFactuur, Verzamelfactuur and CreditTransactie models in prisma/schema.prisma

Deliver:
1. One numbering function, safe when two invoices are created at the same moment
   (unique constraint plus retry), used by both creation paths. The format does not
   change.
2. New fields on ServiceFactuur: btwPercentage and btwBedrag stored at creation;
   updatedAt (@updatedAt); betaalReferentie (optional text).
   New field on Verzamelfactuur: updatedAt.
   New optional fields on CreditTransactie: bedragCents, valuta, orderId, filled from
   the Apple and Google purchase routes from now on.
3. Migration plus a backfill script, NOT applied: updatedAt = createdAt; VAT fields
   from the rate in force when each invoice was created. If you cannot determine that
   rate with certainty for old invoices, STOP and ask.
4. Every screen, PDF and export reads the stored VAT through one helper; remove the
   fixed 1.21.
5. Any code path that updates a ServiceFactuur or Verzamelfactuur with a raw query
   must also move updatedAt; list those you found.

Tests: concurrent creation gives distinct consecutive numbers; an invoice keeps its
amounts when the configured rate changes; the admin screen, the PDF and the export
show the same totals.

Out of scope: any API (that is prompt 8 onwards).
```

## Prompt 5: Institution references and billing address on professionals' invoices

**Why.** Audit items A7 and A9. Professionals' invoices still go to the institution's login e-mail, and institutions cannot put their VAT number, purchase order or cost center on an invoice, so their accounts payable cannot process it without retyping.

```text
Rules for this task (they override anything else you read in the repository):
- One pull request for this task only, on its own branch. Do not merge it and do not deploy.
- Start by reading the files named below. They were located at commit 0d906d55
  (26 Dec 2026); the code has moved on since. If a file or behaviour is not what this
  prompt describes, STOP and report the difference instead of guessing.
- Follow this repository's conventions: Dutch identifiers and comments where the code
  uses them, Prisma migrations in prisma/migrations, Vitest tests in lib/__tests__.
- Every change comes with a test that fails before and passes after. Run npm test and
  npm run lint and paste the result in the PR. If a test fails or you skipped a step,
  say so in the PR; never weaken or skip a test to get green.
- MANDATORY STOP, ask the owner and wait: before running any migration, backfill or
  script against a real database (write the migration, do not apply it); before
  changing any legal or contractual text (terms, privacy statement, consent texts,
  invoice wording, e-mail texts sent to professionals or institutions); before adding
  or changing a secret, an environment variable in the hosting, or a scheduled job.
- Never add anything that assigns a professional to a shift, sets or recommends a rate,
  or collects, holds or pays a professional's money. CaredIn is a platform (Wet DBA).
  If the task seems to need it, STOP and say so.
- No real personal data in tests, fixtures, logs or the PR. No secret in the code.
- In the PR description: what changed for professionals, for institutions and for
  CaredIn staff; what you verified and what you only assumed; what is left to do.

Goal: professionals' invoices reach the institution's billing address and carry the
references its accounts-payable department needs.

Read first:
- lib/factuurVersturen.ts and lib/verzamelFactuurVersturen.ts (login e-mail used)
- lib/serviceFactuurVersturen.ts (already uses the billing address: reuse its logic)
- the billing fields on Employer in prisma/schema.prisma, and lib/factuur.tsx

Deliver:
1. Recipient order for professionals' invoices: the factoring company when the invoice
   was transferred (unchanged), then the billing e-mail, then the login e-mail. Keep
   the existing protection against sending twice.
2. Optional fields: on Employer btwNummer, inkoopordernummer (default purchase order)
   and kostenplaats (default cost center); on the location a kostenplaats that
   overrides the default; on the shift both values, copied at creation and editable by
   the institution until the shift is filled. Validation: at most 64 characters,
   letters, digits, space and - _ / .
3. Show them on the invoice PDF and in the invoice overview export: once in the header
   when all lines share a value, per line otherwise.
4. Accept them in the existing institution API for shifts.
5. Migration, NOT applied; all new fields empty for existing rows.

The labels printed on the invoice are invoice wording: propose them and wait.

Tests: recipient order in each case; header versus per-line display; validation.

Out of scope: the onboarding flow (ask before touching it); the fee invoice.
```

## Prompt 6: VAT line on the invoice of a professional who is not exempt

**Why.** Audit item A10 (found by a partial reading of the template). A professional who charges VAT gets a total 'excluding VAT' with no VAT amount, which is not a valid invoice for the institution.

```text
Rules for this task (they override anything else you read in the repository):
- One pull request for this task only, on its own branch. Do not merge it and do not deploy.
- Start by reading the files named below. They were located at commit 0d906d55
  (26 Dec 2026); the code has moved on since. If a file or behaviour is not what this
  prompt describes, STOP and report the difference instead of guessing.
- Follow this repository's conventions: Dutch identifiers and comments where the code
  uses them, Prisma migrations in prisma/migrations, Vitest tests in lib/__tests__.
- Every change comes with a test that fails before and passes after. Run npm test and
  npm run lint and paste the result in the PR. If a test fails or you skipped a step,
  say so in the PR; never weaken or skip a test to get green.
- MANDATORY STOP, ask the owner and wait: before running any migration, backfill or
  script against a real database (write the migration, do not apply it); before
  changing any legal or contractual text (terms, privacy statement, consent texts,
  invoice wording, e-mail texts sent to professionals or institutions); before adding
  or changing a secret, an environment variable in the hosting, or a scheduled job.
- Never add anything that assigns a professional to a shift, sets or recommends a rate,
  or collects, holds or pays a professional's money. CaredIn is a platform (Wet DBA).
  If the task seems to need it, STOP and say so.
- No real personal data in tests, fixtures, logs or the PR. No secret in the code.
- In the PR description: what changed for professionals, for institutions and for
  CaredIn staff; what you verified and what you only assumed; what is left to do.

Goal: establish whether the invoice of a professional who is NOT VAT-exempt shows the
VAT rate, the VAT amount and the total including VAT, and fix it if it does not.

Read first: lib/factuur.tsx (the totals block), lib/factuurGenereren.ts,
lib/verzamelFactuurGenereren.ts, and where btwVrijgesteld and the professional's VAT
number are stored.

Step 1, no code change: describe in a short note what the PDF shows today for an
exempt and for a non-exempt professional, single and bundled invoice, with the fields
used. STOP and send the note to the owner.

Step 2, only after the owner confirms with their tax adviser which rate and which
mentions apply: add the VAT line and the totals for non-exempt professionals, and
keep the exemption mention for exempt ones.

Tests: totals for both cases, single and bundled; rounding per line versus per invoice
as confirmed in step 1.

Out of scope: deciding who is exempt. That is the professional's own statement.
```

## Prompt 7: Credit notes: design first

**Why.** Audit item A8. There is no credit note. An hours dispute decided against an issued invoice, or a wrong fee invoice, can only be handled outside the system.

```text
Rules for this task (they override anything else you read in the repository):
- One pull request for this task only, on its own branch. Do not merge it and do not deploy.
- Start by reading the files named below. They were located at commit 0d906d55
  (26 Dec 2026); the code has moved on since. If a file or behaviour is not what this
  prompt describes, STOP and report the difference instead of guessing.
- Follow this repository's conventions: Dutch identifiers and comments where the code
  uses them, Prisma migrations in prisma/migrations, Vitest tests in lib/__tests__.
- Every change comes with a test that fails before and passes after. Run npm test and
  npm run lint and paste the result in the PR. If a test fails or you skipped a step,
  say so in the PR; never weaken or skip a test to get green.
- MANDATORY STOP, ask the owner and wait: before running any migration, backfill or
  script against a real database (write the migration, do not apply it); before
  changing any legal or contractual text (terms, privacy statement, consent texts,
  invoice wording, e-mail texts sent to professionals or institutions); before adding
  or changing a secret, an environment variable in the hosting, or a scheduled job.
- Never add anything that assigns a professional to a shift, sets or recommends a rate,
  or collects, holds or pays a professional's money. CaredIn is a platform (Wet DBA).
  If the task seems to need it, STOP and say so.
- No real personal data in tests, fixtures, logs or the PR. No secret in the code.
- In the PR description: what changed for professionals, for institutions and for
  CaredIn staff; what you verified and what you only assumed; what is left to do.

Goal: a written design for credit notes, NOT an implementation.

Read first: the hours dispute flow (app/api/admin/uren-geschil), the bundled invoice
model, the fee invoice creation, and the numbering functions.

Deliver one document in the PR, no code:
1. The cases: (a) CaredIn's fee invoice is wrong; (b) a professional's invoice is
   wrong after it was issued. For (b) the credit note is the professional's document:
   the platform prepares it and the professional agrees to it, exactly as for an
   invoice. CaredIn never issues it in the professional's name without that agreement.
2. For each case: who starts it, who agrees, the numbering series, the link to the
   original invoice, the effect on paid status and on the fee invoice, what the
   institution receives.
3. The data model changes and the migration outline.
4. Open questions for the tax adviser and the lawyer.

STOP after the document. Implementation is a separate prompt once the owner has
answers.
```

## Prompt 8: Integration keys with scopes

**Why.** Three systems will read from the platform: the Finance Hub, the support tool and, later, reporting. Today an API key belongs to one institution. A separate, scoped key keeps these integrations apart from the institutions' API.

```text
Rules for this task (they override anything else you read in the repository):
- One pull request for this task only, on its own branch. Do not merge it and do not deploy.
- Start by reading the files named below. They were located at commit 0d906d55
  (26 Dec 2026); the code has moved on since. If a file or behaviour is not what this
  prompt describes, STOP and report the difference instead of guessing.
- Follow this repository's conventions: Dutch identifiers and comments where the code
  uses them, Prisma migrations in prisma/migrations, Vitest tests in lib/__tests__.
- Every change comes with a test that fails before and passes after. Run npm test and
  npm run lint and paste the result in the PR. If a test fails or you skipped a step,
  say so in the PR; never weaken or skip a test to get green.
- MANDATORY STOP, ask the owner and wait: before running any migration, backfill or
  script against a real database (write the migration, do not apply it); before
  changing any legal or contractual text (terms, privacy statement, consent texts,
  invoice wording, e-mail texts sent to professionals or institutions); before adding
  or changing a secret, an environment variable in the hosting, or a scheduled job.
- Never add anything that assigns a professional to a shift, sets or recommends a rate,
  or collects, holds or pays a professional's money. CaredIn is a platform (Wet DBA).
  If the task seems to need it, STOP and say so.
- No real personal data in tests, fixtures, logs or the PR. No secret in the code.
- In the PR description: what changed for professionals, for institutions and for
  CaredIn staff; what you verified and what you only assumed; what is left to do.

Goal: platform-wide integration keys, each limited to named scopes, managed by an
admin. No endpoint uses them yet.

Read first: lib/apiAuth.ts (the institutions' key: hashed, per employer; do not change
it), lib/cron-auth.ts (constant-time secret comparison), lib/audit.ts.

Deliver:
1. Model IntegrationKey: id, name, keyHash (unique, SHA-256), keyPrefix (for display),
   scopes (list), allowedIps (list, empty means any), lastUsedAt, revokedAt, createdAt,
   createdBy.
2. Key format "cin_live_" followed by 32 random bytes in base64url, sent as
   "Authorization: Bearer ...". Only the hash is stored.
3. Scopes, as constants: finance:read, finance:payments:write, support:read,
   support:act, analytics:read, events:receive-test.
4. A helper authenticateIntegrationKey(request, scope): 401 without a key or with an
   unknown or revoked one; 403 when the scope or the caller's address is not allowed;
   constant-time comparison; lastUsedAt updated; one audit entry per call with the key
   prefix, the path and the status, never the key and never a request body.
5. Rate limit per key: 120 requests a minute, then 429 with Retry-After.
6. Admin screen: create (the key is shown once), list, revoke. Two keys can be active
   at once so that a key can be rotated without interruption.
7. Migration, NOT applied.

Tests: each refusal case; a revoked key; rotation; the rate limit; nothing sensitive
in the audit entry.

Out of scope: any endpoint that uses a key.
```

## Prompt 9: Finance read API

**Why.** The Finance Hub must receive CaredIn's fee invoices without manual exports, and see professionals' invoices read-only to follow late payers. Its client already exists and is tested against a stand-in server; this prompt builds the real one.

```text
Rules for this task (they override anything else you read in the repository):
- One pull request for this task only, on its own branch. Do not merge it and do not deploy.
- Start by reading the files named below. They were located at commit 0d906d55
  (26 Dec 2026); the code has moved on since. If a file or behaviour is not what this
  prompt describes, STOP and report the difference instead of guessing.
- Follow this repository's conventions: Dutch identifiers and comments where the code
  uses them, Prisma migrations in prisma/migrations, Vitest tests in lib/__tests__.
- Every change comes with a test that fails before and passes after. Run npm test and
  npm run lint and paste the result in the PR. If a test fails or you skipped a step,
  say so in the PR; never weaken or skip a test to get green.
- MANDATORY STOP, ask the owner and wait: before running any migration, backfill or
  script against a real database (write the migration, do not apply it); before
  changing any legal or contractual text (terms, privacy statement, consent texts,
  invoice wording, e-mail texts sent to professionals or institutions); before adding
  or changing a secret, an environment variable in the hosting, or a scheduled job.
- Never add anything that assigns a professional to a shift, sets or recommends a rate,
  or collects, holds or pays a professional's money. CaredIn is a platform (Wet DBA).
  If the task seems to need it, STOP and say so.
- No real personal data in tests, fixtures, logs or the PR. No secret in the code.
- In the PR description: what changed for professionals, for institutions and for
  CaredIn staff; what you verified and what you only assumed; what is left to do.

Goal: four read-only endpoints under /api/v1/finance, protected by the scope
finance:read (prompt 8).

Read first: the helper from prompt 8; lib/admin-paginering.ts; the models
ServiceFactuur, Verzamelfactuur, Declaratie, Employer, CreditTransactie; how test
accounts are marked (Employer.isTestAccount, and KvK numbers starting with "test_").

Conventions for all four:
- JSON. Amounts are strings with two decimals ("304.50"), never floats. Date-times are
  ISO 8601 in UTC; date-only fields are YYYY-MM-DD in Europe/Amsterdam.
- Query: updated_since (ISO date-time), limit (1 to 200, default 100), cursor (opaque).
  Order by (updatedAt, id). Answer: { "data": [...], "next_cursor": "..." or null }.
  Two rows with the same updatedAt must never be skipped or repeated across pages.
- Errors: { "error": { "code": "...", "message": "..." } } with 400, 401, 403, 404, 429.
- Test accounts are never returned.
- NEVER return: a professional's IBAN, e-mail, address, VAT number, BIG or SKJ number,
  VOG, identity document, selfie or face data; free text of invoice lines; PDFs.

1. GET /service-invoices. Fields: id; number; type (PER_DECLARATIE or PERIOD); period
   { kind, start, end, transition } or null; issue_date; due_date; hours;
   amount_excl_vat; vat_rate; vat_amount; amount_incl_vat (the stored values of
   prompt 4); employer_id; sent_at; sent_to; paid_at; paid_registered_by; dunning
   { reminder_at, notice_at, final_notice_at, collection_needed }; declaration_ids;
   updated_at.
2. GET /professional-invoices. The bundled invoice is the main object; a declaration
   is returned too, with bundle_id when it sits on a bundle. Fields: id; kind
   (DECLARATIE or VERZAMELFACTUUR); number (null until the professional agreed);
   issued (boolean); status; amount; submitted_at; approved_at; auto_approved;
   issued_at; due_date; sent_at; paid_at; paid_confirmed_by (EMPLOYER or ZZPER);
   receipt_confirmed_at; receipt_problem_at; collection_needed; factored_to (company
   name only); professional { id, display_name, trade_name, kvk }; employer_id;
   bundle_id; period { start, end } and agreed_invoice_day for a bundle; updated_at.
3. GET /employers. Fields: id; company_name; kvk; address; postal_code; city;
   billing_email; billing_contact { name, email }; service_invoice_period; updated_at.
4. GET /credit-transactions. Fields: id; employer_id; created_at; type; credits;
   product; store; store_ref; amount; order_id.

There is NO write in this prompt.

Tests: authentication and scope; one snapshot of the field list per endpoint, so that
an added field is a visible decision; pagination with equal updatedAt values; test
accounts excluded; a number is null before agreement; none of the forbidden fields
appears anywhere in any answer.

Also deliver docs for developers with one curl example per endpoint, using made-up
data.

Out of scope: the existing /api/v1 endpoints and the institutions' key.
```

## Prompt 10: Payment write-back for CaredIn's own fee invoices

**Why.** Today an admin ticks 'paid' by hand on the debtors screen. The Finance Hub finds the payment on the bank statement and should report it, so reminders stop without manual work.

```text
Rules for this task (they override anything else you read in the repository):
- One pull request for this task only, on its own branch. Do not merge it and do not deploy.
- Start by reading the files named below. They were located at commit 0d906d55
  (26 Dec 2026); the code has moved on since. If a file or behaviour is not what this
  prompt describes, STOP and report the difference instead of guessing.
- Follow this repository's conventions: Dutch identifiers and comments where the code
  uses them, Prisma migrations in prisma/migrations, Vitest tests in lib/__tests__.
- Every change comes with a test that fails before and passes after. Run npm test and
  npm run lint and paste the result in the PR. If a test fails or you skipped a step,
  say so in the PR; never weaken or skip a test to get green.
- MANDATORY STOP, ask the owner and wait: before running any migration, backfill or
  script against a real database (write the migration, do not apply it); before
  changing any legal or contractual text (terms, privacy statement, consent texts,
  invoice wording, e-mail texts sent to professionals or institutions); before adding
  or changing a secret, an environment variable in the hosting, or a scheduled job.
- Never add anything that assigns a professional to a shift, sets or recommends a rate,
  or collects, holds or pays a professional's money. CaredIn is a platform (Wet DBA).
  If the task seems to need it, STOP and say so.
- No real personal data in tests, fixtures, logs or the PR. No secret in the code.
- In the PR description: what changed for professionals, for institutions and for
  CaredIn staff; what you verified and what you only assumed; what is left to do.

Goal: the Finance Hub can report that one of CaredIn's OWN fee invoices was paid.
Scope finance:payments:write. Nothing else can be written through this API.

Read first: app/api/admin/debiteuren/[id]/route.ts (the manual mark), lib/debiteuren.ts
(the dunning phase is derived from the paid date).

Deliver:
1. POST /api/v1/finance/service-invoices/{number}/payment
   Body: { "paid_at": "YYYY-MM-DD", "amount": "363.00", "bank_reference": "...",
   "counterparty_name": "...", "source": "BANK" }
   - Unknown number, or an invoice of a test account: 404.
   - Already paid with the same bank_reference: 200 with the current state, nothing
     changes (the call must be repeatable).
   - Already paid with another reference, or by hand: 409, code ALREADY_PAID.
   - amount different from the stored amount including VAT: 422, code AMOUNT_MISMATCH.
   - Otherwise, in one transaction: set the paid date, betaaldGeregistreerdDoor =
     "ERP", betaalReferentie = bank_reference, clear the collection flag, write an
     audit entry with the amount and the reference.
   - Answer 200: the invoice in the format of GET /service-invoices.
2. DELETE on the same path: undoes a payment only when it was registered by "ERP";
   otherwise 409. Audit entry.
3. The admin screen shows who registered a payment (admin or ERP) and the reference.
   The manual button stays.
4. A test that proves there is no route under /api/v1/finance that can write on a
   Declaratie or a Verzamelfactuur. Money between an institution and a professional
   never passes through CaredIn, and no integration may record it.

Tests: every case above; the same call twice; the reminder job no longer selects an
invoice paid this way; scope finance:read alone gets 403.

Out of scope: partial payments (they stay in the Finance Hub until a later decision).
```

## Prompt 11: Event outbox and signed delivery

**Why.** Only two webhook types are really sent today, during the user's request and without retry. The support tool, the Finance Hub and reporting all need to know what happens on the platform without polling. One mechanism, several subscribers.

```text
Rules for this task (they override anything else you read in the repository):
- One pull request for this task only, on its own branch. Do not merge it and do not deploy.
- Start by reading the files named below. They were located at commit 0d906d55
  (26 Dec 2026); the code has moved on since. If a file or behaviour is not what this
  prompt describes, STOP and report the difference instead of guessing.
- Follow this repository's conventions: Dutch identifiers and comments where the code
  uses them, Prisma migrations in prisma/migrations, Vitest tests in lib/__tests__.
- Every change comes with a test that fails before and passes after. Run npm test and
  npm run lint and paste the result in the PR. If a test fails or you skipped a step,
  say so in the PR; never weaken or skip a test to get green.
- MANDATORY STOP, ask the owner and wait: before running any migration, backfill or
  script against a real database (write the migration, do not apply it); before
  changing any legal or contractual text (terms, privacy statement, consent texts,
  invoice wording, e-mail texts sent to professionals or institutions); before adding
  or changing a secret, an environment variable in the hosting, or a scheduled job.
- Never add anything that assigns a professional to a shift, sets or recommends a rate,
  or collects, holds or pays a professional's money. CaredIn is a platform (Wet DBA).
  If the task seems to need it, STOP and say so.
- No real personal data in tests, fixtures, logs or the PR. No secret in the code.
- In the PR description: what changed for professionals, for institutions and for
  CaredIn staff; what you verified and what you only assumed; what is left to do.

Goal: every relevant change writes an event in the same database transaction; a
scheduled job delivers the events, signed, with retries.

Read first: lib/webhook.ts (the institutions' webhooks: do not change their format),
netlify/functions/geplande-taken.mts and lib/geplande-taken.ts (the dispatcher that
runs scheduled work every 5 minutes; a route must finish within 60 seconds),
lib/cron-auth.ts.

Deliver:
1. Models. IntegrationEvent: id (also the idempotency key for receivers), type,
   entityId, payload (JSON), createdAt. IntegrationSubscriber: id, name, url, secret
   reference (the name of an environment variable, never the secret), event type
   prefixes it receives, active. IntegrationDelivery: event, subscriber, attempts,
   nextAttempt, deliveredAt, lastError.
2. A helper that records an event inside the caller's Prisma transaction. If the
   transaction rolls back, the event does not exist.
3. Payloads carry identifiers and statuses only. Never a name, an e-mail address, a
   message text, a document or an amount owed to a professional.
4. First event types, emitted where the change happens:
   service_invoice.created, service_invoice.sent, service_invoice.paid;
   professional_invoice.ready, .issued, .paid_declared, .receipt_confirmed,
   .receipt_problem, .collection_needed;
   declaration.approved, declaration.hours_adjusted, hours_dispute.opened,
   hours_dispute.decided; shift.cancelled (who, hours before start, reason code),
   shift.no_checkin, noshow.confirmed; onboarding.stalled, check.pending,
   check.rejected, check.approved; credit.purchased, credit.refunded.
   List in the PR the exact place of each emission, and any type you could not place.
5. Delivery job, registered in the existing dispatcher, in small batches that fit in
   60 seconds: POST to the subscriber with headers X-CaredIn-Event,
   X-CaredIn-Event-Id and X-CaredIn-Signature: t=<unix seconds>,v1=<hex HMAC-SHA256 of
   t + "." + body>. Any 2xx is a delivery. Retry after 1, 5 and 30 minutes, then 2, 6
   and 24 hours; stop after 10 attempts and raise the existing admin alert.
6. An admin screen: pending and failed deliveries, with a "send again" button.
7. Migrations, NOT applied.

STOP before registering the job in the dispatcher and before adding any subscriber
secret in the hosting.

Tests: event and change committed or rolled back together; signature format; retry
schedule; a slow subscriber does not block the others; nothing is sent when no
subscriber is configured; payloads contain no personal data.

Out of scope: the institutions' existing webhooks.
```

## Prompt 12: Support context API (read-only)

**Why.** The support team answers questions without seeing the account, the shift or the checks, so every answer starts with a search in the admin. The support tool will show this context next to a conversation, read live from the platform, with nothing copied into the tool.

```text
Rules for this task (they override anything else you read in the repository):
- One pull request for this task only, on its own branch. Do not merge it and do not deploy.
- Start by reading the files named below. They were located at commit 0d906d55
  (26 Dec 2026); the code has moved on since. If a file or behaviour is not what this
  prompt describes, STOP and report the difference instead of guessing.
- Follow this repository's conventions: Dutch identifiers and comments where the code
  uses them, Prisma migrations in prisma/migrations, Vitest tests in lib/__tests__.
- Every change comes with a test that fails before and passes after. Run npm test and
  npm run lint and paste the result in the PR. If a test fails or you skipped a step,
  say so in the PR; never weaken or skip a test to get green.
- MANDATORY STOP, ask the owner and wait: before running any migration, backfill or
  script against a real database (write the migration, do not apply it); before
  changing any legal or contractual text (terms, privacy statement, consent texts,
  invoice wording, e-mail texts sent to professionals or institutions); before adding
  or changing a secret, an environment variable in the hosting, or a scheduled job.
- Never add anything that assigns a professional to a shift, sets or recommends a rate,
  or collects, holds or pays a professional's money. CaredIn is a platform (Wet DBA).
  If the task seems to need it, STOP and say so.
- No real personal data in tests, fixtures, logs or the PR. No secret in the code.
- In the PR description: what changed for professionals, for institutions and for
  CaredIn staff; what you verified and what you only assumed; what is left to do.

Goal: read-only endpoints under /api/internal/support, scope support:read, that give a
support agent the context of the person or institution they are talking to.

Read first: lib/onboarding-status.ts, lib/instelling-signalen.ts, lib/annulering.ts,
lib/checkin-vastgelopen.ts, the hours dispute and no-show admin routes, lib/audit.ts.
Reuse what exists; do not build a second version of a status that already has one.

Every call carries the agent's identity in a header set by the support gateway
(X-Support-Agent, an opaque id). Refuse a call without it. Write one audit entry per
call: which agent looked at which account, and when. This is the "who saw what" log.

Deliver:
1. POST /resolve: by e-mail address, phone number or a signed chat token (prompt 14),
   returns the account id, its type (professional or institution user) and the
   institution id when there is one. Unknown: 404, with no hint whether the address
   exists for another type.
2. GET /accounts/{id}: display name, type, language, account state, registration step
   and the list of what is missing, state of each check (pending, approved, rejected,
   expiring) WITHOUT the documents and without their numbers.
3. GET /accounts/{id}/shifts: recent and upcoming shifts with status, times, location
   name, check-in state, cancellation with reason code.
4. GET /accounts/{id}/cases: hours adjustments, hours disputes and no-show cases with
   their state and decision.
5. GET /institutions/{id}: name, KvK, billing contact, fee invoice period, open
   signals.
6. GET /accounts/{id}/invoices: for a professional, their invoices with state only
   (issued, sent, declared paid, received, problem); for an institution, the same for
   invoices addressed to it. No bank details.

NEVER return: identity documents, VOG, BIG or SKJ numbers, BSN, IBAN, selfies, face
data, location history, chat message texts, the independence score or its signals.
The score is excluded until the owner's lawyer has decided whether support may see it;
do not add it behind a flag.

Tests: scope and agent header; the audit entry; one snapshot of the field list per
endpoint; none of the forbidden data in any answer; test accounts are returned only to
a key that has an explicit test flag, or not at all (say which you chose).

Out of scope: any action (prompt 13).
```

## Prompt 13: Support actions API

**Why.** Support needs a few safe actions without admin access. Each one must go through the platform's own rules and audit log, and some actions must stay impossible by design.

```text
Rules for this task (they override anything else you read in the repository):
- One pull request for this task only, on its own branch. Do not merge it and do not deploy.
- Start by reading the files named below. They were located at commit 0d906d55
  (26 Dec 2026); the code has moved on since. If a file or behaviour is not what this
  prompt describes, STOP and report the difference instead of guessing.
- Follow this repository's conventions: Dutch identifiers and comments where the code
  uses them, Prisma migrations in prisma/migrations, Vitest tests in lib/__tests__.
- Every change comes with a test that fails before and passes after. Run npm test and
  npm run lint and paste the result in the PR. If a test fails or you skipped a step,
  say so in the PR; never weaken or skip a test to get green.
- MANDATORY STOP, ask the owner and wait: before running any migration, backfill or
  script against a real database (write the migration, do not apply it); before
  changing any legal or contractual text (terms, privacy statement, consent texts,
  invoice wording, e-mail texts sent to professionals or institutions); before adding
  or changing a secret, an environment variable in the hosting, or a scheduled job.
- Never add anything that assigns a professional to a shift, sets or recommends a rate,
  or collects, holds or pays a professional's money. CaredIn is a platform (Wet DBA).
  If the task seems to need it, STOP and say so.
- No real personal data in tests, fixtures, logs or the PR. No secret in the code.
- In the PR description: what changed for professionals, for institutions and for
  CaredIn staff; what you verified and what you only assumed; what is left to do.

Goal: a small set of actions under /api/internal/support/actions, scope support:act,
each audited with the agent's identity.

Read first: the existing admin routes for the same actions (login link, reminders,
secure upload link, hours dispute, account blocking) and reuse their logic.

Deliver, each as its own endpoint:
1. Send a new sign-in link to the account's own verified e-mail address. Never to an
   address given in the request.
2. Send the list of what is missing to finish registration.
3. Remind the institution to review submitted hours. The message is about approving
   hours; it must not ask for payment and must not speak for the professional.
4. Send the secure upload link for documents.
5. Open an hours dispute or a no-show case in the existing flow, with a reference to
   the support conversation id. Support opens; the existing admin decision stays.
6. Request that an account be blocked. The request is pending until an admin approves
   it in the admin (four eyes); support cannot block on its own.

Every action: idempotency key in a header; rate limited per account; audit entry;
answer with the resulting state.

Deliberately absent, and a test must prove no such route exists: assigning a
professional to a shift, proposing or selecting a professional, changing or suggesting
a rate, marking any invoice paid, anything that moves or collects money.

The texts of the messages in 1 to 4 are sent to professionals and institutions: reuse
existing texts unchanged, or propose new ones and STOP for approval.

Tests: each action, its idempotency, its rate limit and its audit entry; the four-eyes
rule; the absent routes.
```

## Prompt 14: Chat linked to the account and the case, with a signed context

**Why.** The chat already asks for a topic and a case, but the conversation is tied to the user and the shift by free text only. The support tool should receive who is writing and about what, without asking again and without trusting what the browser claims.

```text
Rules for this task (they override anything else you read in the repository):
- One pull request for this task only, on its own branch. Do not merge it and do not deploy.
- Start by reading the files named below. They were located at commit 0d906d55
  (26 Dec 2026); the code has moved on since. If a file or behaviour is not what this
  prompt describes, STOP and report the difference instead of guessing.
- Follow this repository's conventions: Dutch identifiers and comments where the code
  uses them, Prisma migrations in prisma/migrations, Vitest tests in lib/__tests__.
- Every change comes with a test that fails before and passes after. Run npm test and
  npm run lint and paste the result in the PR. If a test fails or you skipped a step,
  say so in the PR; never weaken or skip a test to get green.
- MANDATORY STOP, ask the owner and wait: before running any migration, backfill or
  script against a real database (write the migration, do not apply it); before
  changing any legal or contractual text (terms, privacy statement, consent texts,
  invoice wording, e-mail texts sent to professionals or institutions); before adding
  or changing a secret, an environment variable in the hosting, or a scheduled job.
- Never add anything that assigns a professional to a shift, sets or recommends a rate,
  or collects, holds or pays a professional's money. CaredIn is a platform (Wet DBA).
  If the task seems to need it, STOP and say so.
- No real personal data in tests, fixtures, logs or the PR. No secret in the code.
- In the PR description: what changed for professionals, for institutions and for
  CaredIn staff; what you verified and what you only assumed; what is left to do.

Goal: a chat conversation started by a signed-in user is linked by identifier to the
account and to the chosen case, and the platform can hand a short-lived signed context
to the support gateway.

Read first: lib/klantenservice.ts, app/api/chat/start/route.ts,
app/api/chat/dossiers/route.ts, the ChatConversation model.

Deliver:
1. Optional foreign keys on the conversation: the user, and the shift or declaration
   chosen as the case. Filled for signed-in users; empty for visitors. Migration, NOT
   applied; no backfill from free text.
2. A signed context token for the gateway: account id, account type, case type and id,
   topic, app version and screen, issued-at and a 10-minute expiry. Signed with a
   server secret (HMAC-SHA256); no personal data in it beyond the ids.
3. Verification of that token in POST /resolve of prompt 12.

STOP before adding the signing secret to the hosting.

Tests: token round trip, expiry, tampering; a visitor conversation stays unlinked; a
user cannot obtain a token for someone else's case.

Out of scope: moving the chat to another tool; changing the chat's texts.
```

## Prompt 15: Small clean-ups found during the re-audit

**Why.** Three places where the code or its comments contradict what the app actually does. Each can mislead the next person, human or not.

```text
Rules for this task (they override anything else you read in the repository):
- One pull request for this task only, on its own branch. Do not merge it and do not deploy.
- Start by reading the files named below. They were located at commit 0d906d55
  (26 Dec 2026); the code has moved on since. If a file or behaviour is not what this
  prompt describes, STOP and report the difference instead of guessing.
- Follow this repository's conventions: Dutch identifiers and comments where the code
  uses them, Prisma migrations in prisma/migrations, Vitest tests in lib/__tests__.
- Every change comes with a test that fails before and passes after. Run npm test and
  npm run lint and paste the result in the PR. If a test fails or you skipped a step,
  say so in the PR; never weaken or skip a test to get green.
- MANDATORY STOP, ask the owner and wait: before running any migration, backfill or
  script against a real database (write the migration, do not apply it); before
  changing any legal or contractual text (terms, privacy statement, consent texts,
  invoice wording, e-mail texts sent to professionals or institutions); before adding
  or changing a secret, an environment variable in the hosting, or a scheduled job.
- Never add anything that assigns a professional to a shift, sets or recommends a rate,
  or collects, holds or pays a professional's money. CaredIn is a platform (Wet DBA).
  If the task seems to need it, STOP and say so.
- No real personal data in tests, fixtures, logs or the PR. No secret in the code.
- In the PR description: what changed for professionals, for institutions and for
  CaredIn staff; what you verified and what you only assumed; what is left to do.

Goal: remove three contradictions, with no change in behaviour.

1. lib/zzp-factuurperiode.ts still says the professional chooses the invoicing
   frequency, while lib/factuurdag.ts and app/api/profile/verzamelfactuur/route.ts say
   the institution chooses. Establish which code is still used. If the old file is
   dead, remove it; if not, STOP and report, because then the behaviour is ambiguous.
2. The schema comment on the fee invoice period says the four-week period is no longer
   offered, while lib/service-factuur-periode.ts offers it. Correct the comment to
   match the code. Do not change the code.
3. The error message of the per-shift agreement route
   (app/api/declaraties/[id]/akkoord/route.ts) points to a setting the professional no
   longer has. This is a text shown to professionals: propose a new wording in the PR
   and STOP for approval.

Tests: none needed for comments; for 1, the existing tests still pass after removal.
```

## Prompt 16: Nightly aggregates for reporting

**Why.** Management questions that cross systems (filled shifts, cancellations, registration funnel) need numbers from the platform. Aggregating at the source means no detail about a person ever leaves it.

```text
Rules for this task (they override anything else you read in the repository):
- One pull request for this task only, on its own branch. Do not merge it and do not deploy.
- Start by reading the files named below. They were located at commit 0d906d55
  (26 Dec 2026); the code has moved on since. If a file or behaviour is not what this
  prompt describes, STOP and report the difference instead of guessing.
- Follow this repository's conventions: Dutch identifiers and comments where the code
  uses them, Prisma migrations in prisma/migrations, Vitest tests in lib/__tests__.
- Every change comes with a test that fails before and passes after. Run npm test and
  npm run lint and paste the result in the PR. If a test fails or you skipped a step,
  say so in the PR; never weaken or skip a test to get green.
- MANDATORY STOP, ask the owner and wait: before running any migration, backfill or
  script against a real database (write the migration, do not apply it); before
  changing any legal or contractual text (terms, privacy statement, consent texts,
  invoice wording, e-mail texts sent to professionals or institutions); before adding
  or changing a secret, an environment variable in the hosting, or a scheduled job.
- Never add anything that assigns a professional to a shift, sets or recommends a rate,
  or collects, holds or pays a professional's money. CaredIn is a platform (Wet DBA).
  If the task seems to need it, STOP and say so.
- No real personal data in tests, fixtures, logs or the PR. No secret in the code.
- In the PR description: what changed for professionals, for institutions and for
  CaredIn staff; what you verified and what you only assumed; what is left to do.

Goal: one endpoint, scope analytics:read, that returns counts already aggregated by
the platform. No row about an individual professional.

Deliver:
1. GET /api/v1/analytics/daily?date=YYYY-MM-DD returning, per region and function:
   shifts posted, filled and cancelled; cancellations by who cancelled, by hours-before
   bucket and by reason code; hours worked; registrations started and completed per
   step; declarations approved, by hand and automatically.
2. Small-number rule: any cell that counts fewer than 10 professionals is returned as
   null with "suppressed": true.
3. Institutions may be identified (they are organisations); professionals never are.
4. Rates: only if the owner's lawyer has approved it, and then only as a distribution
   per region and function with the small-number rule. Until then, no rate in this
   endpoint. STOP and ask rather than adding it.

Tests: totals equal the detailed data for a seeded day; the small-number rule; no
identifier of a professional anywhere; test accounts excluded.

Out of scope: any ranking, score or recommendation about a professional or a rate.
```
