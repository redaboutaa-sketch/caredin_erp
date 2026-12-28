# Pilot prompt, phase A: the invoicing fixes (prompts 1 to 7)

| | |
|---|---|
| **For** | The owner of the CaredIn app, who runs it with Claude Code in the app's own repository |
| **Version** | 1.0, 27 December 2026 |
| **Goes with** | [`docs/07-caredin-api-prompts.md`](07-caredin-api-prompts.md), version 2.0. This page adds no change to the app: it only drives the prompts of that document |
| **Status** | **Run on 28 December 2026.** Prompts 1 to 5 are merged, prompt 6 waits for the tax adviser, prompt 7 delivered its design. Kept as a record: do not run it again. Result and re-check: `docs/09-reaudit.md` |

A short "pilot" prompt for the first phase of work in the app: **the invoicing fixes**, prompts 1 to 7 of `docs/07`. They close the ten audit items A1 to A10 that the re-audit of 26 December 2026 found still open (`docs/09-reaudit.md`).

It does not replace those prompts and does not run them in one go. It makes Claude Code take them one by one, each on its own branch and pull request, and stop for you after each. Seven prompts reviewed one at a time is slower than one big change, and that is the point: these touch invoice numbers, dates and totals.

**Why this phase comes first.** The finance API of the second phase (`docs/14`) publishes invoices to another system. Opened on today's code, it would publish numbers that can still change, paid marks that are incomplete and VAT that is recomputed on screen.

| Audit item | What is wrong today | Prompt |
|---|---|---|
| A4 | "Paid" on a bundled invoice does not reach its declarations | 1 |
| A2, A3 | Invoice number and due date given at download; invoice date is the creation date | 2 |
| A5 | Lines can change after a bundled invoice was issued | 3 |
| A1, A6 | VAT recomputed on screen; two numbering methods for service invoices | 4 |
| A7, A9 | Invoices sent to the login e-mail; institution references missing | 5 |
| A10 | No VAT line for a professional who charges VAT | 6 |
| A8 | No credit note | 7 (design only, then a decision) |

## Before you start

- Download `docs/07-caredin-api-prompts.md` to your machine, **outside** the app's repository, and note its path.
- Work on a machine where the app's tests run. No access to the production database is needed, and none should be given.
- Plan the reviews: prompts 1 to 3 are small; prompt 4 is medium; prompt 6 needs a tax check; prompt 7 stops after a design for you to decide.
- Prompts 1 to 4 are independent and can be merged in any order. Prompts 5 and 6 need prompt 2 merged. Prompt 7 needs 1, 2 and 4 merged.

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
4. The prompts were written against commit 0d906d55 (26 Dec 2026). Before each prompt,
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

This session: PHASE A, invoicing fixes. Prompts 1, 2, 3, 4, 5, 6, 7 of the file, in that
order. Nothing else from the file, even if it looks related.

Before prompt 1, do a read-only check and STOP:
- the current commit of the default branch, and how far it is from 0d906d55;
- for prompts 1 to 7, each file the prompt names: found or missing;
- whether the tests and the linter pass on the default branch before any change. If
  they do not, say so and wait: do not fix unrelated failures on your own;
- anything already done on the default branch.
Wait for the owner's "go".

Special cases in this phase
- Prompt 2 changes when an invoice gets its number and date. Existing invoices are not
  renumbered. Anything about invoice wording is a mandatory stop.
- Prompt 5 needs prompt 2 merged. Prompt 6 needs prompt 2 merged and has two steps:
  step 1 is a note for the owner's tax adviser, then STOP. Step 2 is built only after
  the owner confirms the adviser's answer. Do not answer the tax question yourself.
- Prompt 7 is a design first. Deliver the design document the prompt asks for, then
  STOP. Build nothing of it until the owner has decided.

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
When prompt 7 has been handled, give a closing report: the table; for each audit item
A1 to A10 whether it is closed, with the test that shows it; every script the owner
still has to review and run; every question still open. Then stop. Do not start
prompt 8 or later: that is another session.

If something goes wrong: stop where you are, leave the branch as it is, and report. Do
not try a second approach without the owner's go-ahead.
```

## After this phase

- Apply the migrations and run the repair scripts yourself, after review, as each prompt describes.
- Send the consultant a fresh read-only copy of the app. The ten audit items are then checked again against the code, and the result recorded, before the second phase starts.
- Then go on with [`docs/14-app-pilot-apis.md`](14-app-pilot-apis.md).
