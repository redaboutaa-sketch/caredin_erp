// Questions: what comes in, what goes out, and the rules in between.

import { all, get, newId, run, tx } from "../db";
import { isOpen } from "../domain/clock";
import { looksLikeIdentityDocument, scrubText } from "../domain/documents";
import { languageCheck, type LanguageHit } from "../domain/language";
import { autoColour, priority, sla, usedMinutes, WAITING, type Colour, type SlaState, type Status } from "../domain/light";
import { can, requireCan } from "../domain/permissions";
import type { Account, Shift } from "../platform/port";
import { audit, NotFound, now, platform, rules, topics, type User } from "./core";

interface Row {
  id: number; account_id: string | null; contact_index: number; sender_name: string | null; sender_via: string | null;
  channel: string; subject: string; topic_suggested: string | null; topic: string | null; status: Status;
  manual_colour: Colour | null; shift_id: string | null; restricted: number; phone_menu: number | null;
  received_at: number; first_reply_at: number | null; solved_at: number | null;
  clock_used_min: number; clock_since: number | null; draft: string | null; alerted: number;
}

export interface QuestionView {
  id: number; accountId: string | null; channel: string; subject: string; topic: string | null; topicSuggested: string | null;
  status: Status; restricted: boolean; shiftId: string | null; receivedAt: number; firstReplyAt: number | null; solvedAt: number | null;
  draft: string | null; manualColour: Colour | null;
  colour: Colour; why: string;
  sla: { target: number; used: number; left: number; state: SlaState };
  who: { name: string; sub: string };
  preview: string;
}

export interface Message { id: string; at: number; kind: "in" | "out" | "note" | "sys" | "signal"; channel: string | null; body: string; author: string | null; attachments: { name: string; removed: boolean }[] }

export class LanguageBlocked extends Error {
  constructor(public hits: LanguageHit[]) { super("The message was not sent: the language check found something to change."); this.name = "LanguageBlocked"; }
}

export const CHANNELS: Record<string, string> = {
  chat: "App chat", whatsapp: "WhatsApp", phone: "Phone", email: "E-mail", form: "Contact form", meta: "Instagram / Facebook", linkedin: "LinkedIn", app: "App signal",
};

const mask = (s: string) => s.replace(/[^\s@.+-]/g, "•");

/** Who is asking, as far as this role may know. */
export function describeSender(q: { account_id: string | null; contact_index: number; sender_name: string | null; sender_via: string | null }, account: Account | undefined, pii: boolean): { name: string; sub: string } {
  if (!account) return { name: pii ? q.sender_name ?? "Unknown sender" : "Unlinked sender", sub: `Not linked to an account${q.sender_via ? ` · ${q.sender_via}` : ""}` };
  if (account.type === "institution") {
    const c = account.contacts[q.contact_index] ?? account.contacts[0];
    return { name: pii ? c.name : `Contact ${q.contact_index + 1}`, sub: `${pii ? account.name : `Institution ${account.id}`} · ${c.role}` };
  }
  return { name: pii ? account.name : `Freelancer ${account.id}`, sub: `Freelancer · ${account.role}` };
}
export const maskUnless = (pii: boolean, s: string) => (pii ? s : mask(s));

async function view(rows: Row[], user: User): Promise<QuestionView[]> {
  const [t, r, tp, p] = [await now(), await rules(), await topics(), await platform()];
  const pii = can(user.role, "pii");
  const previews = new Map<number, string>();
  if (rows.length) {
    const msgs = await all<{ question_id: number; body: string }>(
      `SELECT DISTINCT ON (question_id) question_id, body FROM messages WHERE kind IN ('in','out') AND question_id IN (${rows.map((x) => x.id).join(",")}) ORDER BY question_id, at DESC, seq DESC`);
    for (const m of msgs) previews.set(m.question_id, m.body);
  }
  const out: QuestionView[] = [];
  for (const q of rows) {
    const shift = q.shift_id ? await p.shift(q.shift_id) : undefined;
    const input = { restricted: !!q.restricted, phoneMenu: q.phone_menu, topic: q.topic ?? q.topic_suggested, manualColour: q.manual_colour, shift: shift ? { start: shift.start, end: shift.end, status: shift.status } : null };
    const auto = autoColour(input, t, r, tp);
    const colour = q.manual_colour ?? auto.colour;
    out.push({
      id: q.id, accountId: q.account_id, channel: q.channel, subject: q.subject, topic: q.topic, topicSuggested: q.topic_suggested, status: q.status,
      restricted: !!q.restricted, shiftId: q.shift_id, receivedAt: q.received_at, firstReplyAt: q.first_reply_at, solvedAt: q.solved_at, draft: q.draft,
      manualColour: q.manual_colour, colour, why: q.manual_colour ? `Set by hand (the rules say ${auto.colour})` : auto.why,
      sla: sla(q.status, { usedMin: q.clock_used_min, since: q.clock_since }, colour, t, r),
      who: describeSender(q, q.account_id ? await p.account(q.account_id) : undefined, pii),
      preview: pii ? previews.get(q.id) ?? "" : "",
    });
  }
  return out.sort((a, b) => { const x = priority(a.colour, a.sla), y = priority(b.colour, b.sla); return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]; });
}

export interface Filter { colour?: string; status?: string; channel?: string; q?: string; open?: boolean }

/**
 * The inbox. Safety and fraud questions are never in it, for anyone: they are
 * only reachable through restrictedQuestions(), so search and lists cannot leak them.
 */
export async function listQuestions(user: User, f: Filter = {}): Promise<QuestionView[]> {
  const where = ["restricted = 0"], params: (string | number)[] = [];
  if (f.status) { where.push("status = ?"); params.push(f.status); }
  if (f.open) where.push("status <> 'solved'");
  if (f.channel) { where.push("channel = ?"); params.push(f.channel); }
  if (f.q && can(user.role, "pii")) {
    where.push("(subject ILIKE ? OR CAST(id AS TEXT) = ? OR id IN (SELECT question_id FROM messages WHERE body ILIKE ?))");
    params.push(`%${f.q}%`, f.q.replace(/^#/, ""), `%${f.q}%`);
  }
  const rows = await all<Row>(`SELECT * FROM questions WHERE ${where.join(" AND ")}`, ...params);
  const views = await view(rows, user);
  return f.colour ? views.filter((v) => v.colour === f.colour) : views;
}

export async function restrictedQuestions(user: User): Promise<QuestionView[]> {
  requireCan(user.role, "safety", "open the safety and fraud list");
  await audit(user.id, "Opened the restricted list", "safety", null);
  return view(await all<Row>("SELECT * FROM questions WHERE restricted = 1"), user);
}

async function load(user: User, id: number): Promise<Row> {
  const q = await get<Row>("SELECT * FROM questions WHERE id = ?", id);
  // A restricted question does not exist for someone who may not see the list.
  if (!q || (q.restricted && !can(user.role, "safety"))) throw new NotFound("This question does not exist");
  return q;
}

export async function getQuestion(user: User, id: number): Promise<{ question: QuestionView; messages: Message[]; shift: Shift | undefined }> {
  const q = await load(user, id);
  const [question] = await view([q], user);
  const pii = can(user.role, "pii");
  const rows = await all<{ id: string; at: number; kind: Message["kind"]; channel: string | null; body: string; author: string | null }>(
    "SELECT m.id, m.at, m.kind, m.channel, m.body, u.name AS author FROM messages m LEFT JOIN users u ON u.id = m.author_id WHERE m.question_id = ? ORDER BY m.at, m.seq", id);
  const atts = await all<{ message_id: string; name: string; removed: number }>(
    "SELECT a.message_id, a.name, a.removed FROM attachments a JOIN messages m ON m.id = a.message_id WHERE m.question_id = ?", id);
  const messages = rows.map((m) => ({
    ...m,
    // Without the right to see personal data, what customers wrote is hidden; our own notes and system lines stay readable.
    body: pii || m.kind === "sys" || m.kind === "signal" || m.kind === "note" ? m.body : "Hidden: this role does not see what customers and agents wrote.",
    attachments: atts.filter((a) => a.message_id === m.id).map((a) => ({ name: pii ? a.name : "attachment", removed: !!a.removed })),
  }));
  if (q.restricted) await audit(user.id, "Viewed restricted question", "question", id);
  return { question, messages, shift: q.shift_id ? await (await platform()).shift(q.shift_id) : undefined };
}

async function addMessage(questionId: number, kind: Message["kind"], body: string, o: { channel?: string | null; author?: string | null; at?: number } = {}): Promise<string> {
  const id = newId("msg");
  await run("INSERT INTO messages (id, question_id, at, kind, channel, body, author_id) VALUES (?, ?, ?, ?, ?, ?, ?)",
    id, questionId, o.at ?? (await now()), kind, o.channel ?? null, body, o.author ?? null);
  return id;
}
export const systemLine = (questionId: number, body: string) => addMessage(questionId, "sys", body);

/** The colour a question has right now, and the minutes used on its clock. */
async function current(q: Row): Promise<{ colour: Colour; used: number; t: number }> {
  const [t, r, tp, p] = [await now(), await rules(), await topics(), await platform()];
  const shift = q.shift_id ? await p.shift(q.shift_id) : undefined;
  const colour = q.manual_colour ?? autoColour({ restricted: !!q.restricted, phoneMenu: q.phone_menu, topic: q.topic ?? q.topic_suggested, manualColour: null, shift: shift ?? null }, t, r, tp).colour;
  return { colour, t, used: usedMinutes({ usedMin: q.clock_used_min, since: q.clock_since }, colour, t, r) };
}

/**
 * Sends a reply. The language check comes first and cannot be skipped: a text
 * with a hit is kept as a draft and nothing leaves.
 */
export async function reply(user: User, id: number, body: string, then: "progress" | "wait_customer" = "progress"): Promise<void> {
  requireCan(user.role, "reply", "send a reply");
  const text = body.trim();
  if (!text) throw new Error("Write a reply first.");
  await tx(async () => {
    const q = await load(user, id);
    if (q.status === "solved") throw new Error("This question is solved. A new message from the customer reopens it.");
    const hits = languageCheck(text);
    if (hits.length) {
      await run("UPDATE questions SET draft = ? WHERE id = ?", text, id);
      await audit(user.id, "Reply blocked by the language check", "question", id, hits.map((h) => h.why).join("; "));
      return hits;
    }
    const t = await now();
    await addMessage(id, "out", text, { channel: q.channel === "app" ? "chat" : q.channel, author: user.id, at: t });
    // We answered: the clock goes back to zero and waits for the customer's next message.
    await run("UPDATE questions SET draft = NULL, status = ?, first_reply_at = COALESCE(first_reply_at, ?), clock_used_min = 0, clock_since = NULL WHERE id = ?", then, t, id);
    await audit(user.id, "Sent a reply", "question", id);
    return [];
  }).then((hits) => { if (hits.length) throw new LanguageBlocked(hits); });
}

export async function note(user: User, id: number, body: string): Promise<void> {
  requireCan(user.role, "note", "write an internal note");
  if (!body.trim()) throw new Error("Write a note first.");
  await tx(async () => {
    await load(user, id);
    await addMessage(id, "note", body.trim(), { author: user.id });
    await audit(user.id, "Wrote an internal note", "question", id);
  });
}

export async function setStatus(user: User, id: number, status: Status, topic?: string): Promise<void> {
  requireCan(user.role, status === "solved" ? "close" : "note", status === "solved" ? "close a question" : "change the status");
  await tx(async () => {
    const q = await load(user, id);
    if (q.status === status) return;
    const { used, t } = await current(q);
    if (status === "solved") {
      // A question is only closed with a topic: that is what the overview is built on.
      const chosen = topic || q.topic;
      if (!chosen || !(await get("SELECT 1 FROM topics WHERE name = ?", chosen))) throw new Error("Choose a topic before closing the question.");
      await run("UPDATE questions SET status = 'solved', topic = ?, solved_at = ?, clock_used_min = ?, clock_since = NULL WHERE id = ?", chosen, t, used, id);
    } else if (WAITING.includes(status)) {
      await run("UPDATE questions SET status = ?, clock_used_min = ?, clock_since = NULL WHERE id = ?", status, used, id);
    } else {
      await run("UPDATE questions SET status = ?, solved_at = NULL, clock_used_min = ?, clock_since = COALESCE(clock_since, ?) WHERE id = ?", status, used, t, id);
    }
    await systemLine(id, `Status: ${q.status} → ${status}${WAITING.includes(status) ? " · clock stopped" : ""}`);
    await audit(user.id, `Status → ${status}`, "question", id);
  });
}

export async function setColour(user: User, id: number, colour: Colour | null): Promise<void> {
  requireCan(user.role, "colour", "change the colour");
  await tx(async () => {
    const q = await load(user, id);
    if (q.restricted && colour && colour !== "red") throw new Error("A safety or fraud question stays red.");
    const { used } = await current(q);
    // Minutes already used are kept; from now on the clock follows the new colour's hours.
    await run("UPDATE questions SET manual_colour = ?, clock_used_min = ?, clock_since = CASE WHEN clock_since IS NULL THEN NULL ELSE CAST(? AS BIGINT) END WHERE id = ?", colour, used, await now(), id);
    await systemLine(id, colour ? `Colour set by hand: ${colour}` : "Colour back to the rules");
    await audit(user.id, colour ? `Colour → ${colour}` : "Colour → automatic", "question", id);
  });
  await raiseAlerts();
}

export interface Incoming {
  channel: string; subject: string; text: string;
  accountId?: string | null; contactIndex?: number; senderName?: string; senderVia?: string;
  topic?: string | null; shiftId?: string | null; phoneMenu?: number | null;
  attachments?: string[]; questionId?: number; kind?: "in" | "signal"; at?: number;
}

/** A message arrives. The documents rule runs before anything is stored. */
export async function receive(m: Incoming): Promise<{ id: number; removed: number }> {
  const out = await tx(async () => {
    const t = m.at ?? (await now());
    const scrubbed = scrubText(m.text);
    const files = (m.attachments ?? []).map((name) => ({ name, removed: looksLikeIdentityDocument(name) }));
    const removed = scrubbed.removed + files.filter((f) => f.removed).length;
    let id = m.questionId;
    if (id) {
      const q = await get<Row>("SELECT * FROM questions WHERE id = ?", id);
      if (!q) throw new NotFound("This question does not exist");
      // A new message from the customer restarts the clock, and reopens a question that was waiting or solved.
      await run("UPDATE questions SET status = CASE WHEN status IN ('wait_customer','solved') THEN 'progress' ELSE status END, solved_at = NULL, clock_since = COALESCE(clock_since, ?) WHERE id = ?", t, id);
    } else {
      const topic = m.topic && (await get<{ restricted: number }>("SELECT restricted FROM topics WHERE name = ?", m.topic));
      id = ((await get<{ n: number }>("SELECT COALESCE(MAX(id), 1000) + 1 AS n FROM questions"))!).n;
      await run(
        `INSERT INTO questions (id, account_id, contact_index, sender_name, sender_via, channel, subject, topic_suggested, shift_id, restricted, phone_menu, received_at, clock_since)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        id, m.accountId ?? null, m.contactIndex ?? 0, m.accountId ? null : m.senderName ?? null, m.senderVia ?? null, m.channel, m.subject.trim() || "(no subject)",
        topic ? m.topic! : null, m.shiftId ?? null, topic && topic.restricted ? 1 : 0, m.phoneMenu ?? null, t, t);
    }
    const msg = await addMessage(id, m.kind ?? "in", scrubbed.text, { channel: m.channel, at: t });
    for (const f of files) await run("INSERT INTO attachments (id, message_id, name, removed) VALUES (?, ?, ?, ?)", newId("att"), msg, f.removed ? "identity document (deleted)" : f.name, f.removed ? 1 : 0);
    if (removed) {
      const link = await (await platform()).act("upload_link", { accountId: m.accountId ?? undefined, reference: `question ${id}` });
      await addMessage(id, "sys", `Documents rule: ${removed === 1 ? "one item" : `${removed} items`} looked like an identity document or a citizen service number and ${removed === 1 ? "was" : "were"} deleted before storage. ${link}.`, { at: t });
      await audit(null, "Documents rule removed content", "question", id, `${removed} item(s)`);
    }
    return { id, removed };
  });
  await raiseAlerts();
  return out;
}

/** Alerts the support lead once for every open question that is red. */
export async function raiseAlerts(): Promise<void> {
  const rows = await all<Row>("SELECT * FROM questions WHERE alerted = 0 AND status <> 'solved'");
  if (!rows.length) return;
  const [r, p] = [await rules(), await platform()];
  for (const q of rows) {
    const { colour, t } = await current(q);
    if (colour !== "red") continue;
    const shift = q.shift_id ? await p.shift(q.shift_id) : undefined;
    const open = isOpen(r.urgent, t);
    const soon = !!shift && (shift.start - t) / 3_600_000 <= r.afterHoursAlert && shift.end > t;
    const why = open ? "Inside the urgent line's hours" : soon ? `Outside hours, but the shift starts within ${r.afterHoursAlert} hours` : `Held until the urgent line opens (no shift within ${r.afterHoursAlert} hours)`;
    await run("INSERT INTO alerts (id, at, question_id, sent, why) VALUES (?, ?, ?, ?, ?)", newId("alert"), t, q.id, open || soon ? 1 : 0, why);
    await run("UPDATE questions SET alerted = 1 WHERE id = ?", q.id);
  }
}

export interface AlertRow { at: number; question_id: number; sent: number; why: string }
/** Alerts of questions the inbox shows. Restricted ones are only listed on the restricted screen. */
export async function alerts(limit = 10): Promise<AlertRow[]> {
  return all<AlertRow>("SELECT a.at, a.question_id, a.sent, a.why FROM alerts a JOIN questions q ON q.id = a.question_id WHERE q.restricted = 0 ORDER BY a.at DESC LIMIT ?", limit);
}

export interface Canned { id: number; title: string; topic: string; informal: string; business: string }
export const cannedReplies = () => all<Canned>("SELECT * FROM canned_replies ORDER BY id");

export interface SignalRow { at: number; type: string; entity_id: string | null; question_id: number | null; detail: string }
export const signals = (limit = 50) => all<SignalRow>(
  "SELECT s.at, s.type, s.entity_id, s.question_id, s.detail FROM signals s LEFT JOIN questions q ON q.id = s.question_id WHERE COALESCE(q.restricted, 0) = 0 ORDER BY s.at DESC LIMIT ?", limit);
