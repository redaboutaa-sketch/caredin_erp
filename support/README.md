# CaredIn Support: demonstration

A support desk for CaredIn, built from the team's mockup "Caredin Support CRM" (audited in
[`docs/08`](../docs/08-audit-support-crm.md)). It turns the mockup's rules into a real
application with a server, a database and tests, on **invented data only**.

**What it is for.** Letting the team try the rules before choosing how to run support for
real. The agreed direction is to buy the inbox and build only a small gateway around it
([`docs/11`](../docs/11-support-outils-architecture.md)). This demonstration is not that
inbox and is not meant to go to production: it has no real sign-in and no channel is
connected. Its rules and tests are what the gateway will reuse.

## Run it

```bash
npm install
npm run dev
```

Open http://localhost:3200. The role is chosen at the bottom of the side bar.
`npm run reset` deletes the local database; the next start creates a fresh one.

```bash
npm test
```

35 tests: the rules on their own (`tests/domain.test.ts`) and through the services with a
database (`tests/services.test.ts`).

## What to try

| Try | Where | What happens |
|---|---|---|
| Write "you are DBA-proof, we guarantee it" as a reply | Any question | Nothing is sent. The text stays as a draft with what to change |
| Receive a message with `passport_scan.jpg` and the text `BSN 111222333` | Demo controls | The file and the number are deleted before storage; the secure upload link goes out |
| Move the clock by an hour, then a day | Demo controls | Questions turn late during opening hours only; a question waiting on the customer stays stopped |
| Switch to the support agent or to IT | Side bar | The safety and fraud list is gone, and its question answers "not found" |
| Switch to IT | Side bar | Names are masked and customers' words are hidden |
| Ask for an account block, then decide it as IT | A question, then Block requests | Two people are needed; the one who asked cannot decide |

## Rules built in, each with a test

- **Language check before sending.** A reply with a forbidden promise is not sent (DBA-proof,
  guarantees, "we'll sort it", rate advice, a promised date, insurance cover, choosing a
  freelancer, collecting a freelancer's payment, the independence indicator). A reminder
  about CaredIn's *own* fee invoice is allowed.
- **Documents rule.** Identity documents and citizen service numbers are deleted on arrival.
  A nine-digit number is only treated as a BSN when its check digit fits.
- **Reply clock.** Dutch time on the server, public holidays closed, red on the urgent line,
  grey on calendar time; stops while waiting, back to zero on our reply, restarts on the
  customer's next message.
- **Traffic light.** Red for a shift within 24 hours, phone option 9, safety or fraud;
  otherwise the topic decides.
- **Restricted list.** Safety and fraud questions are in no list, search or alert feed.
  Only the support lead opens them, and every opening is recorded.
- **Roles.** Functions, not persons. The AI role cannot send. IT sees no personal data.
- **Log.** Who viewed which card, used which button, changed what.
- **Platform stays a platform.** No button assigns a freelancer, touches a rate or records a
  freelancer's payment, and a test fails if one is added.

## One source per piece of information

The support database (`db/migrations/0001_init.sql`) holds conversations and what support
did. It holds no customer table. Persons, institutions, shifts, cases and invoices are read
through `lib/platform/port.ts` when a screen needs them, and are answered here by invented
data (`lib/platform/fake.ts`). Replacing that file by calls to the platform's support API
(prompts 12 and 13 of [`docs/07`](../docs/07-caredin-api-prompts.md)) leaves the rest unchanged.

## Not built

- Real sign-in, and any connection to WhatsApp, phone, e-mail or social channels.
- AI drafts. Only the rule "never on these topics" is shown.
- The dashboard, the improvement list, help pages, satisfaction question, merging duplicates.
- Showing masked personal data to IT on request.
- Changing the rules on screen: the Rules page is read-only.
- Deciding a case: that belongs to the platform's admin.

## Changed on purpose compared with the mockup

| Mockup | Here | Why (`docs/08`) |
|---|---|---|
| Roles named after two people | Generic roles | F1 |
| "We will collect" always blocked | Allowed for CaredIn's own fee invoice | F3 |
| Any nine digits removed as a BSN | Check digit applied | F4 |
| Hours in the browser's time zone, no holidays | Server, Dutch time, holidays | F5 |
| Freelancer invoice "Paid" | "Paid according to the institution" | F6 |
| "€3 per shift" in canned replies | No amount | F7, still to be confirmed |
| Independence indicator on the customer card | Not shown | Waiting for the lawyer |
| Support decides disputes | Support opens a case; the platform's admin decides | Decision must stay on file in the platform |
| A case can be opened at any time | Refused once the freelancer's invoice for the shift is issued | In the app, hours are disputed before the invoice exists; after issue only a credit note could correct it, and there is none yet (re-check of 28 December 2026) |

## Before any real use

EU hosting, a processor agreement, a data protection impact assessment, personal sign-in,
a legal review of the canned replies, and the open decisions of `docs/08` and `docs/11`
(on-call duty for the urgent line, retention, who else may open the restricted list).
