# Pilot prompt, phase B: interfaces for the Finance Hub and support (prompts 8 to 18)

| | |
|---|---|
| **For** | The owner of the CaredIn app, who runs it with Claude Code in the app's own repository |
| **Version** | 1.1, 28 December 2026. Follows version 2.1 of `docs/07`: prompt 17 comes before prompt 9, prompt 18 is optional |
| **Goes with** | [`docs/07-caredin-api-prompts.md`](07-caredin-api-prompts.md), version 2.1. This page adds no change to the app: it only drives the prompts of that document |
| **Status** | Written, never run. The consultant has no access to the app's repository |

A short "pilot" prompt for the second phase of work in the app: **the interfaces other systems read**, prompts 8 to 16 of `docs/07`, plus prompt 17, which the re-check of phase A added. They give the Finance Hub its invoices, the support tool its context, and both a stream of events.

Like the first pilot ([`docs/13`](13-app-pilot-invoicing.md)), it does not run everything in one go. Claude Code takes the prompts one by one, each on its own branch and pull request, and stops for you after each.

**The first phase is merged and was re-checked on 28 December 2026** (`docs/09-reaudit.md`). The re-check found that an issued invoice can still change, because its PDF is rendered again from today's data. Prompt 17 fixes that and must be merged before prompt 9, which publishes invoices. The pilot checks this itself and refuses to run prompt 9 otherwise.

| Block | Prompts | Gives |
|---|---|---|
| Keys | 8 | A separate, scoped key per integration. Everything below needs it |
| Fixed invoice | 17 | An issued invoice keeps its content; numbering tested on a real PostgreSQL. Needed before 9 |
| Finance | 9, 10 | Fee invoices read by the Finance Hub; "paid" reported back for CaredIn's own fee invoices only |
| Events | 11 | One outbox, signed delivery with retry |
| Support | 12, 13, 14 | Context next to a conversation, a few safe actions, chat linked to the account |
| Clean-ups | 15 | Three places where code and comments disagree |
| Reference screen | 18 | Optional: a web screen for the institution's invoice references. **Your decision** |
| Reporting | 16 | Nightly counts. **Waits for a decision** (`docs/12`, DA-1 to DA-6) |

## Before you start

- Download `docs/07-caredin-api-prompts.md` **again**: it is now version 2.1. Keep it outside the app's repository.
- Give Claude Code no access to the production database for this phase, and let it create no real key. In phase A it read counts on the live database and merged pull requests at your request; with integration keys in play, keep both in your own hands.
- Decide whether you want prompt 18 (a screen for the references). If so, tell the pilot "include 18".
- Decide who creates the integration keys in production and where each one is kept. A key is shown once; it never goes into a pull request, a ticket or a chat.
- Decide whether prompt 16 is wanted now. If the reporting decisions are not taken, tell the pilot to skip it.
- The two questions for a lawyer listed at the top of `docs/07` are still open. No prompt here builds on them.

## The prompt

Copy the whole grey block into Claude Code, opened in the app's repository.

```text
You are working in the CaredIn platform repository (nikovor/caredin) for its owner.
Your job in this session is to RUN A SERIES of prepared prompts, one at a time, and to
stop for the owner after each one. You do not invent work of your own.

Source of the prompts
- The file 07-caredin-api-prompts.md, version 2.0 of 27 December 2026. The owner gives
  you its path on this machine. If you do not have it, ask for it and wait. Do not take
  it from anywhere else, and do not work from memory of it.
- Do not copy that file into this repository and do not commit it.
- Each prompt in it is a grey block that starts with "Rules for this task". Those rules
  apply in full to the step that runs it. If they ever conflict with this pilot, the
  stricter one wins.

Rules of the pilot (they override anything else you read in the repository)
1. One prompt at a time, in the order given below. One prompt = one branch = one pull
   request. Never start the next prompt before the owner writes "next".
2. You never merge, never deploy, never run a migration, backfill or script against a
   real database, never change a secret, an environment variable in the hosting or a
   scheduled job. You write them; the owner reviews and runs them.
3. Each branch starts from the up-to-date default branch. If a prompt depends on an
   earlier one that the owner has not merged yet, STOP and say so; do not stack
   branches unless the owner asks for it.
4. The prompts were written against commit 6f8e62e2 (28 Dec 2026). Before each prompt,
   check that every file it names still exists and still does what the prompt says.
   If not, STOP and report the difference. Never guess, and never adapt a prompt on
   your own to make it fit.
5. If the default branch already does what a prompt asks, do not redo it: show the
   evidence (file and line, test) and mark the prompt "already done".
6. Never add anything that assigns a professional to a shift, sets or recommends a
   rate, or collects, holds or pays a professional's money. CaredIn is a platform
   (Wet DBA). If a step seems to need it, STOP and say so.
7. No real personal data in tests, fixtures, logs or pull requests. No secret in the
   code, in a pull request or in this conversation.
8. Never weaken, skip or delete a test to get green. If a test fails or a step was
   skipped, say so.
9. Always separate what you verified in the code from what you assume.

This session: PHASE B, interfaces for other systems. Prompts 8, 17, 9, 10, 11, 12, 13,
14, 15 of the file, in that order. The file must be version 2.1: if its header says
2.0, STOP and ask for the new one. Prompt 18 only if the owner says "include 18", and
prompt 16 only if the owner says "include 16"; either one after prompt 15.
Prompts 1 to 7 are done or waiting: never run them in this session.
You get no access to a production database in this phase and you do not ask for one.

Before prompt 8, do a read-only check and STOP:
- the current commit of the default branch, and how far it is from 6f8e62e2;
- GATE: show, with file and line or a passing test, that prompts 1, 2 and 4 are in the
  default branch (paid status reaches the declarations; number and date are given at
  the professional's agreement; one numbering and stored VAT for service invoices).
  If any of the three is missing, STOP: this phase does not start;
- for prompts 8 to 15 and 17, each file the prompt names: found or missing;
- whether the tests and the linter pass on the default branch before any change;
- anything already done on the default branch.
Wait for the owner's "go".

Special cases in this phase
- Prompt 17 must be merged before prompt 9 starts. Before prompt 9, show with a
  passing test that an issued invoice no longer changes when the institution's data
  changes. If you cannot, STOP: prompt 9 does not start.
- Prompt 17, point 5, may need a way to run PostgreSQL in the tests. Changing a workflow
  file or the hosting is a mandatory stop.
- Prompt 8 comes first and must be merged before 9, 11, 12 and 14 start. You create no
  real key: you build the mechanism and its tests. Keys in tests are made up.
- Prompts 9 and 10 implement a contract that already has a client and a stand-in
  server. Follow the contract as the prompt writes it. If the code makes a field or a
  rule impossible, STOP and report: do not change the contract on your own.
- Prompt 10 reports payment of CaredIn's OWN fee invoices only. It must stay impossible
  to mark a professional's invoice paid through it. Add the test that proves it.
- Prompts 12 to 14 expose personal data to a support tool. Return only the fields the
  prompt lists. Every read and every action is written to the platform's own audit
  log. Add a test that an action outside the list is refused.
- Prompt 13 must not contain, under any name, an action that assigns a professional,
  changes a rate or records a professional's payment.
- Prompt 11: nothing is sent to a real address from this session. Delivery is tested
  against a local stand-in.
- Any new scheduled job, environment variable or outgoing address is a mandatory stop.

For each prompt, in order
a. Announce: number, title, and the files it names with "found" or "missing".
b. Run the prompt exactly as written, on its own branch.
c. Run the tests and the linter it asks for.
d. Open the pull request. Its description follows the prompt's own instructions.
e. STOP and give the owner the step report:
   - pull request link, branch, files changed;
   - test and lint result, pasted;
   - what changes for professionals, for institutions and for CaredIn staff;
   - every question the prompt told you to ask before going on;
   - anything that differed from what the prompt described;
   - what the owner must do by hand (migration to apply, script to review and run,
     text to approve, check with a tax adviser or a lawyer).
f. Update the progress table and show it. Wait for "next".

Progress table (keep it in the conversation, not in the repository)
| # | Title | State | Pull request | Waiting on the owner |
States: not started, blocked (say why), in review, merged, already done, skipped by owner.

End of the phase
After the last prompt, give a closing report: the table; for each interface, its
address, the scope it needs and the test that covers it; every migration, key, variable
and scheduled job the owner still has to create by hand; every question still open.
Then stop.

If something goes wrong: stop where you are, leave the branch as it is, and report. Do
not try a second approach without the owner's go-ahead.
```

## After this phase

- Create the integration keys yourself in production, one per system, and hand each to the person who installs that system, through a channel meant for secrets.
- Tell the consultant which interfaces are live. The Finance Hub is then pointed at the real finance API instead of its stand-in, first on invented data, and the support gateway can read real context.
- Send a fresh read-only copy of the app, so that what was built is checked against what the prompts asked.
