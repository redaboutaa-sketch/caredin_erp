// Buttons towards the platform. Each one is a request to the platform, which
// applies its own rules; here it is checked, recorded and shown in the thread.

import { all, get, newId, run, tx } from "../db";
import { requireCan } from "../domain/permissions";
import type { PlatformAction } from "../platform/port";
import { audit, NotFound, now, platform, type User } from "./core";
import { getQuestion, systemLine } from "./questions";

export const BUTTONS: { id: Exclude<PlatformAction, "block_account">; label: string; needs: "account" | "freelancer" | "shift" }[] = [
  { id: "login_link", label: "Send a new sign-in link", needs: "account" },
  { id: "missing_list", label: "Send the list of what is missing", needs: "freelancer" },
  { id: "upload_link", label: "Send the secure upload link", needs: "account" },
  { id: "remind_hours", label: "Remind the institution to review hours", needs: "shift" },
  { id: "open_case", label: "Open a case (hours or no-show)", needs: "shift" },
];

export async function useButton(user: User, questionId: number, button: string): Promise<string> {
  requireCan(user.role, "buttons", "use the buttons towards the platform");
  const def = BUTTONS.find((b) => b.id === button);
  if (!def) throw new Error("This button does not exist.");
  const { question } = await getQuestion(user, questionId);
  const p = await platform();
  const account = question.accountId ? await p.account(question.accountId) : undefined;
  if (def.needs === "shift" && !question.shiftId) throw new Error("This question is not linked to a shift.");
  if (def.needs !== "shift" && !account) throw new Error("This sender is not linked to an account yet.");
  if (def.needs === "freelancer" && account?.type !== "freelancer") throw new Error("This button is for freelancers.");
  if (def.id === "open_case") {
    // As in the platform: hours are disputed before the invoice exists. Once the freelancer has issued it,
    // only a credit note could correct it, and the platform has none yet.
    const shift = await p.shift(question.shiftId!);
    const issued = shift?.freelancerId ? (await p.professionalInvoices(shift.freelancerId)).some((i) => i.shiftId === shift.id) : false;
    if (issued) throw new Error("The freelancer's invoice for this shift is already issued, so a case can no longer be opened. A correction after issue needs a credit note, which the platform does not have yet.");
  }
  return tx(async () => {
    const result = await p.act(def.id, { accountId: question.accountId ?? undefined, shiftId: question.shiftId ?? undefined, reference: `question ${questionId}` });
    await systemLine(questionId, `Button "${def.label}": ${result}.`);
    await audit(user.id, `Used button: ${def.label}`, "question", questionId, question.accountId ?? question.shiftId ?? undefined);
    return result;
  });
}

export interface BlockRequest {
  id: string; account_id: string; question_id: number | null; reason: string; requested_by: string; requested_name: string; requested_at: number;
  decided_name: string | null; decided_at: number | null; decision: "APPROVED" | "REFUSED" | null;
}

/** Support may only ask for an account to be blocked. */
export async function requestBlock(user: User, questionId: number, reason: string): Promise<void> {
  requireCan(user.role, "block:request", "ask for an account to be blocked");
  if (!reason.trim()) throw new Error("Give the reason for the request.");
  const { question } = await getQuestion(user, questionId);
  if (!question.accountId) throw new Error("This sender is not linked to an account yet.");
  await tx(async () => {
    if (await get("SELECT 1 FROM block_requests WHERE account_id = ? AND decision IS NULL", question.accountId)) throw new Error("A request for this account is already waiting.");
    await run("INSERT INTO block_requests (id, account_id, question_id, reason, requested_by, requested_at) VALUES (?, ?, ?, ?, ?, ?)",
      newId("blk"), question.accountId, questionId, reason.trim(), user.id, await now());
    await systemLine(questionId, "Block requested. Nothing is blocked until IT approves.");
    await audit(user.id, "Requested an account block", "account", question.accountId);
  });
}

/** IT decides, and never on its own request. */
export async function decideBlock(user: User, requestId: string, approve: boolean): Promise<void> {
  requireCan(user.role, "block:approve", "decide on a block request");
  await tx(async () => {
    const r = await get<{ account_id: string; question_id: number | null; requested_by: string; decision: string | null }>("SELECT * FROM block_requests WHERE id = ?", requestId);
    if (!r) throw new NotFound("This request does not exist");
    if (r.decision) throw new Error("This request was already decided.");
    if (r.requested_by === user.id) throw new Error("The person who asked cannot decide: a second person is needed.");
    await run("UPDATE block_requests SET decided_by = ?, decided_at = ?, decision = ? WHERE id = ?", user.id, await now(), approve ? "APPROVED" : "REFUSED", requestId);
    const result = approve ? await (await platform()).act("block_account", { accountId: r.account_id, reference: `request ${requestId}` }) : "The request was refused; the account stays as it is";
    if (r.question_id) await systemLine(r.question_id, `Block request ${approve ? "approved" : "refused"} by IT. ${result}.`);
    await audit(user.id, approve ? "Approved an account block" : "Refused an account block", "account", r.account_id);
  });
}

export const blockRequests = () => all<BlockRequest>(
  `SELECT b.id, b.account_id, b.question_id, b.reason, b.requested_by, u.name AS requested_name, b.requested_at, d.name AS decided_name, b.decided_at, b.decision
   FROM block_requests b JOIN users u ON u.id = b.requested_by LEFT JOIN users d ON d.id = b.decided_by ORDER BY b.requested_at DESC`);
