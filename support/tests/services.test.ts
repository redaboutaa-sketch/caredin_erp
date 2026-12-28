import { beforeAll, beforeEach, describe, expect, it } from "vitest";

process.env.SUPPORT_DB_PATH = ":memory:";

import { all, get } from "@/lib/db";
import { resetDemo } from "@/lib/bootstrap";
import { languageCheck } from "@/lib/domain/language";
import { Forbidden } from "@/lib/domain/permissions";
import { PLATFORM_ACTIONS } from "@/lib/platform/port";
import { REPLIES } from "@/lib/seed";
import { BUTTONS, blockRequests, decideBlock, requestBlock, useButton } from "@/lib/services/actions";
import { accountCard } from "@/lib/services/context";
import { auditTrail, NotFound, setSetting, type User } from "@/lib/services/core";
import { alerts, getQuestion, LanguageBlocked, listQuestions, note, receive, reply, restrictedQuestions, setColour, setStatus, signals } from "@/lib/services/questions";

const lead: User = { id: "u_lead", name: "Lead", role: "SUPPORT_LEAD" };
const agent: User = { id: "u_agent", name: "Agent", role: "SUPPORT_AGENT" };
const it_: User = { id: "u_it", name: "IT", role: "IT_ADMIN" };
const ai: User = { id: "u_ai", name: "AI", role: "AI_ASSISTANT" };
const advance = (min: number) => setSetting("demo_offset_min", String(min));

beforeAll(resetDemo);
beforeEach(resetDemo);

describe("canned replies", () => {
  it("all pass the language check themselves", () => {
    for (const [id, , , informal, business] of REPLIES) expect([id, languageCheck(informal), languageCheck(business)]).toEqual([id, [], []]);
  });
});

describe("language check before sending", () => {
  it("does not send a text with a hit, and keeps it as a draft", async () => {
    await expect(reply(lead, 1040, "Yes, with Caredin you are DBA-proof. We guarantee it.")).rejects.toBeInstanceOf(LanguageBlocked);
    const { question, messages } = await getQuestion(lead, 1040);
    expect(messages.filter((m) => m.kind === "out")).toHaveLength(0);
    expect(question.draft).toContain("DBA-proof");
    expect(question.firstReplyAt).toBeNull();
    expect((await auditTrail()).some((a) => a.action === "Reply blocked by the language check")).toBe(true);
  });
  it("sends a clean text, clears the draft and resets the clock", async () => {
    await reply(lead, 1040, "Caredin is designed so that freelancers choose their own shifts. This helps limit risks.", "wait_customer");
    const { question, messages } = await getQuestion(lead, 1040);
    expect(messages.at(-1)).toMatchObject({ kind: "out", channel: "email" });
    expect(question).toMatchObject({ draft: null, status: "wait_customer" });
    expect(question.sla).toMatchObject({ used: 0, state: "paused" });
    expect(question.firstReplyAt).not.toBeNull();
  });
  it("lets nobody send who may not: the AI role and IT", async () => {
    await expect(reply(ai, 1039, "Hello")).rejects.toBeInstanceOf(Forbidden);
    await expect(reply(it_, 1039, "Hello")).rejects.toBeInstanceOf(Forbidden);
  });
});

describe("documents rule on incoming messages", () => {
  it("deletes an identity document and a BSN before storage", async () => {
    const { id, removed } = await receive({ channel: "whatsapp", accountId: "f2", subject: "My papers", text: "Here is my passport, BSN 111222333, phone 0612345678.", attachments: ["passport_scan.jpg", "kvk-extract.pdf"] });
    expect(removed).toBe(2);
    const { messages } = await getQuestion(lead, id);
    expect(messages[0].body).toBe("Here is my passport, BSN [number removed], phone 0612345678.");
    expect(messages[0].attachments).toEqual(expect.arrayContaining([{ name: "identity document (deleted)", removed: true }, { name: "kvk-extract.pdf", removed: false }]));
    expect(messages[1]).toMatchObject({ kind: "sys" });
    expect(JSON.stringify(await all("SELECT * FROM attachments"))).not.toContain("passport_scan");
    expect(JSON.stringify(await all("SELECT body FROM messages"))).not.toContain("111222333");
  });
});

describe("reply clock", () => {
  it("stops while waiting on the customer and restarts on their next message", async () => {
    await setStatus(lead, 1045, "wait_customer");
    const before = (await getQuestion(lead, 1045)).question.sla;
    await advance(600);
    expect((await getQuestion(lead, 1045)).question.sla).toMatchObject({ state: "paused", used: before.used });
    await receive({ questionId: 1045, channel: "chat", subject: "", text: "Any news?" });
    const after = (await getQuestion(lead, 1045)).question;
    expect(after.status).toBe("progress");
    expect(after.sla.state).not.toBe("paused");
  });
  it("needs a topic to close, and a customer message reopens", async () => {
    await expect(setStatus(lead, 1039, "solved", "Nonsense")).rejects.toThrow("Choose a topic");
    await setStatus(lead, 1039, "solved", "Login");
    expect((await getQuestion(lead, 1039)).question).toMatchObject({ status: "solved", topic: "Login" });
    await receive({ questionId: 1039, channel: "whatsapp", subject: "", text: "Still not working" });
    expect((await getQuestion(lead, 1039)).question.status).toBe("progress");
  });
});

describe("traffic light and alerts", () => {
  it("makes a question about a shift within 24 hours red, whatever the topic", async () => {
    const { id } = await receive({ channel: "chat", accountId: "f1", subject: "Idea about my shift", text: "Small idea", topic: "Idea or wish", shiftId: "S-2301" });
    const { question } = await getQuestion(lead, id);
    expect(question).toMatchObject({ colour: "red" });
    expect((await alerts()).some((a) => a.question_id === id)).toBe(true);
  });
  it("alerts once per red question and lists red first", async () => {
    const list = await listQuestions(lead, { open: true });
    expect(list[0].colour).toBe("red");
    expect(await all("SELECT question_id FROM alerts WHERE question_id = 1048")).toHaveLength(1);
    await setColour(lead, 1042, "red");
    await setColour(lead, 1042, null);
    await setColour(lead, 1042, "red");
    expect(await all("SELECT 1 FROM alerts WHERE question_id = 1042")).toHaveLength(1);
  });
});

describe("restricted list", () => {
  it("is in no list, no search and no alert feed, for anyone", async () => {
    for (const u of [lead, agent, it_, ai]) {
      expect((await listQuestions(u)).some((q) => q.id === 1046)).toBe(false);
      expect((await listQuestions(u, { q: "Unsafe" })).some((q) => q.id === 1046)).toBe(false);
      expect((await listQuestions(u, { q: "threatening" })).some((q) => q.id === 1046)).toBe(false);
    }
    expect((await alerts(100)).some((a) => a.question_id === 1046)).toBe(false);
    expect((await signals(100)).some((s) => s.question_id === 1046)).toBe(false);
  });
  it("opens for the support lead only, and records it", async () => {
    expect((await restrictedQuestions(lead)).map((q) => q.id)).toEqual([1046]);
    await getQuestion(lead, 1046);
    expect((await auditTrail()).some((a) => a.action === "Viewed restricted question" && a.entity_id === "1046")).toBe(true);
    for (const u of [agent, it_, ai]) {
      await expect(restrictedQuestions(u)).rejects.toBeInstanceOf(Forbidden);
      await expect(getQuestion(u, 1046)).rejects.toBeInstanceOf(NotFound);
      await expect(note(u, 1046, "x")).rejects.toThrow();
    }
  });
  it("puts a new safety question on the restricted list by its topic", async () => {
    const { id } = await receive({ channel: "phone", accountId: "f6", subject: "Something is wrong", text: "I think someone uses a false name.", topic: "Safety or fraud" });
    expect((await listQuestions(lead)).some((q) => q.id === id)).toBe(false);
    expect((await restrictedQuestions(lead)).some((q) => q.id === id)).toBe(true);
    await expect(setColour(lead, id, "green")).rejects.toThrow("stays red");
  });
});

describe("personal data by role", () => {
  it("masks names and hides customer text for IT", async () => {
    const { account } = await accountCard(it_, "f1");
    expect(account.name).toBe("Freelancer f1");
    expect(account.type === "freelancer" && account.email).not.toContain("sanne");
    const { question, messages } = await getQuestion(it_, 1045);
    expect(question.who.name).toBe("Freelancer f1");
    expect(JSON.stringify(messages)).not.toContain("De Linde");
    expect((await listQuestions(it_, { q: "Linde" })).length).toBe((await listQuestions(it_)).length);
  });
  it("records who looked at a card", async () => {
    await accountCard(lead, "i1");
    await accountCard(lead, "i1");
    expect((await auditTrail()).filter((a) => a.action === "Viewed card" && a.entity_id === "i1")).toHaveLength(1);
  });
});

describe("buttons towards the platform", () => {
  it("offers nothing that assigns, prices or pays", () => {
    const all_ = [...PLATFORM_ACTIONS, ...BUTTONS.map((b) => `${b.id} ${b.label}`)].join(" ").toLowerCase();
    for (const word of ["assign", "rate", "tarief", "pay", "collect", "price", "match", "select"]) expect(all_).not.toContain(word);
  });
  it("records a button in the thread and in the log", async () => {
    await useButton(agent, 1039, "login_link");
    const { messages } = await getQuestion(agent, 1039);
    expect(messages.at(-1)?.body).toContain("Send a new sign-in link");
    expect((await auditTrail())[0]).toMatchObject({ action: "Used button: Send a new sign-in link", entity_id: "1039" });
    await expect(useButton(agent, 1039, "remind_hours")).rejects.toThrow("not linked to a shift");
    await expect(useButton(agent, 1041, "login_link")).rejects.toThrow("not linked to an account");
    await expect(useButton(it_, 1039, "login_link")).rejects.toBeInstanceOf(Forbidden);
    await expect(useButton(agent, 1039, "block_account")).rejects.toThrow("does not exist");
  });
  it("opens a case before the invoice is issued, and refuses once it is", async () => {
    // 1047: no check-in on S-2300, no invoice yet.
    await useButton(agent, 1047, "open_case");
    expect((await getQuestion(agent, 1047)).messages.at(-1)?.body).toContain("Open a case");
    // S-2288: the freelancer has issued and sent the invoice.
    const { id } = await receive({ channel: "email", accountId: "i3", subject: "Hours on an invoice we already received", text: "We think one hour too many was invoiced.", shiftId: "S-2288" });
    const before = (await getQuestion(agent, id)).messages.length;
    await expect(useButton(agent, id, "open_case")).rejects.toThrow("already issued");
    expect((await getQuestion(agent, id)).messages.length).toBe(before);
  });
  it("blocks an account only on a request by support and a decision by IT", async () => {
    await expect(requestBlock(agent, 1042, "Suspicious")).rejects.toBeInstanceOf(Forbidden);
    await requestBlock(lead, 1042, "Sign-up with someone else's KvK number");
    await expect(requestBlock(lead, 1042, "Again")).rejects.toThrow("already waiting");
    const [req] = await blockRequests();
    await expect(decideBlock(lead, req.id, true)).rejects.toBeInstanceOf(Forbidden);
    await decideBlock(it_, req.id, true);
    expect((await blockRequests())[0]).toMatchObject({ decision: "APPROVED", decided_name: "Alex (IT admin)" });
    await expect(decideBlock(it_, req.id, false)).rejects.toThrow("already decided");
    await expect(get("SELECT 1")).resolves.toBeTruthy();
  });
});
