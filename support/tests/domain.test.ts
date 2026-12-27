import { describe, expect, it } from "vitest";
import { fromZoned, holidays, isOpen, workMinutes, zoned, type Schedule } from "@/lib/domain/clock";
import { autoColour, priority, sla, type Rules, type Topic } from "@/lib/domain/light";
import { languageCheck } from "@/lib/domain/language";
import { isBsn, looksLikeIdentityDocument, scrubText } from "@/lib/domain/documents";
import { can } from "@/lib/domain/permissions";

const open: Schedule = { days: [1, 2, 3, 4, 5], from: "08:30", to: "17:30", closedOnHolidays: true };
const urgent: Schedule = { days: [0, 1, 2, 3, 4, 5, 6], from: "06:30", to: "23:30", closedOnHolidays: false };
const rules: Rules = { open, urgent, sla: { red: 30, orange: 120, green: 240, grey: 10080 }, shiftHours: 24, riskAt: 75, afterHoursAlert: 12 };
const topics: Topic[] = [
  { name: "Invoice", colour: "orange", noAi: true, restricted: false },
  { name: "Idea or wish", colour: "grey", noAi: false, restricted: false },
];
const at = (y: number, m: number, d: number, time: string) => { const [h, mi] = time.split(":").map(Number); return fromZoned(y, m, d, h * 60 + mi); };

describe("clock", () => {
  it("converts Dutch local time in winter and in summer", () => {
    expect(new Date(at(2027, 1, 12, "09:00")).toISOString()).toBe("2027-01-12T08:00:00.000Z");
    expect(new Date(at(2027, 7, 12, "09:00")).toISOString()).toBe("2027-07-12T07:00:00.000Z");
    expect(zoned(Date.parse("2027-07-12T22:30:00Z")).date).toBe("2027-07-13");
  });
  it("counts only opening hours, across a weekend", () => {
    // Friday 16:30 to Monday 09:30: one hour on Friday, one on Monday.
    expect(workMinutes(at(2027, 1, 15, "16:30"), at(2027, 1, 18, "09:30"), open)).toBe(120);
  });
  it("keeps a working day at nine hours when the clocks change", () => {
    // Monday after the switch to summer time (29 March 2026).
    expect(workMinutes(at(2026, 3, 27, "17:30"), at(2026, 3, 30, "17:30"), open)).toBe(540);
  });
  it("is closed on public holidays for opening hours, not for the urgent line", () => {
    expect(holidays(2027)).toContain("2027-03-29"); // Easter Monday
    expect(holidays(2027)).toContain("2027-04-27"); // King's Day
    expect(holidays(2026)).toContain("2026-12-25");
    expect(workMinutes(at(2026, 12, 25, "08:00"), at(2026, 12, 25, "18:00"), open)).toBe(0);
    expect(workMinutes(at(2026, 12, 25, "08:00"), at(2026, 12, 25, "18:00"), urgent)).toBe(600);
    expect(isOpen(open, at(2026, 12, 25, "10:00"))).toBe(false);
    expect(isOpen(urgent, at(2026, 12, 25, "10:00"))).toBe(true);
  });
  it("uses calendar time without a schedule", () => {
    expect(workMinutes(at(2027, 1, 16, "10:00"), at(2027, 1, 17, "10:00"), null)).toBe(1440);
  });
});

describe("traffic light", () => {
  const base = { restricted: false, phoneMenu: null, topic: null, manualColour: null, shift: null };
  const now = at(2027, 1, 12, "10:00");
  it("is red for safety, phone option 9 and a shift within 24 hours", () => {
    expect(autoColour({ ...base, restricted: true }, now, rules, topics).colour).toBe("red");
    expect(autoColour({ ...base, phoneMenu: 9 }, now, rules, topics).colour).toBe("red");
    const soon = { start: now + 5 * 3_600_000, end: now + 13 * 3_600_000, status: "accepted" };
    expect(autoColour({ ...base, topic: "Idea or wish", shift: soon }, now, rules, topics).colour).toBe("red");
  });
  it("follows the topic otherwise, and green by default", () => {
    const later = { start: now + 72 * 3_600_000, end: now + 80 * 3_600_000, status: "accepted" };
    expect(autoColour({ ...base, topic: "Invoice", shift: later }, now, rules, topics).colour).toBe("orange");
    expect(autoColour(base, now, rules, topics).colour).toBe("green");
    const done = { start: now - 3_600_000, end: now, status: "completed" };
    expect(autoColour({ ...base, topic: "Invoice", shift: done }, now, rules, topics).colour).toBe("orange");
  });
  it("turns at risk at 75% and late at the deadline", () => {
    const since = at(2027, 1, 12, "09:00");
    const clock = { usedMin: 0, since };
    expect(sla("new", clock, "orange", since + 60 * 60_000, rules).state).toBe("ok");
    expect(sla("new", clock, "orange", since + 95 * 60_000, rules).state).toBe("risk");
    expect(sla("new", clock, "orange", since + 121 * 60_000, rules).state).toBe("late");
  });
  it("stops while waiting and when solved", () => {
    const paused = { usedMin: 50, since: null };
    expect(sla("wait_customer", paused, "orange", now, rules)).toMatchObject({ state: "paused", used: 50 });
    expect(sla("solved", paused, "orange", now, rules).state).toBe("done");
  });
  it("runs a red question on the urgent line, in the evening too", () => {
    const since = at(2027, 1, 12, "20:00");
    expect(sla("new", { usedMin: 0, since }, "red", since + 31 * 60_000, rules).state).toBe("late");
    expect(sla("new", { usedMin: 0, since }, "orange", since + 31 * 60_000, rules).used).toBe(0);
  });
  it("orders red first; a late question moves up one colour", () => {
    const sort = (l: [number, number, number][]) => [...l].sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
    const lateGreen = priority("green", { state: "late", left: -5 });
    const okGreen = priority("green", { state: "ok", left: 10 });
    const okOrange = priority("orange", { state: "ok", left: 100 });
    const okRed = priority("red", { state: "ok", left: 20 });
    expect(sort([okGreen, lateGreen, okOrange, okRed])).toEqual([okRed, okOrange, lateGreen, okGreen]);
  });
});

describe("language check", () => {
  const why = (t: string) => languageCheck(t).map((h) => h.why);
  it("blocks the forbidden promises", () => {
    expect(why("Yes, you are DBA-proof with us.")).toContain('Never claim "DBA-proof"');
    expect(why("Don't worry, we'll sort it.")).toContain('No "we\'ll sort it" promises');
    expect(why("We guarantee a nurse.")).toContain("No guarantees");
    expect(why("I recommend a rate of 45 euro.")).toContain("No rate advice (Wet DBA)");
    expect(why("It will be approved by tomorrow.")).toContain("Never promise a date");
    expect(why("You are insured during the shift.")).toContain("Never promise insurance cover");
    expect(why("We will find a replacement.")).toContain("We never choose a freelancer for an institution");
    expect(why("Wij regelen het.")).toContain('No "we\'ll sort it" promises');
    expect(why("Your independence score is fine.")).toContain("The independence indicator is internal only");
  });
  it("blocks collecting for a professional but not a reminder of CaredIn's own invoice", () => {
    expect(why("We will collect the payment for you.")).toContain("We never collect payments for a freelancer");
    expect(why("If our invoice CS2026-1018 stays open, we will chase the payment.")).toEqual([]);
    expect(why("Our invoice is clear. For your freelancer, we will collect the payment.")).toContain("We never collect payments for a freelancer");
  });
  it("lets a neutral text through and reports where a hit is", () => {
    expect(languageCheck("The platform makes it possible to request a replacement.")).toEqual([]);
    const text = "Sure. We promise it.";
    const [hit] = languageCheck(text);
    expect(text.slice(hit.index, hit.index + hit.length)).toBe("We promise");
  });
});

describe("documents rule", () => {
  it("recognises identity documents by name", () => {
    for (const n of ["IMG_passport_tom.jpg", "paspoort.pdf", "VOG 2026.pdf", "id-kaart.png", "rijbewijs.jpg"]) expect(looksLikeIdentityDocument(n)).toBe(true);
    for (const n of ["invoice-CS2026-1018.pdf", "rooster.xlsx", "bigger-picture.png"]) expect(looksLikeIdentityDocument(n)).toBe(false);
  });
  it("removes a BSN but leaves other nine-digit numbers", () => {
    expect(isBsn("111222333")).toBe(true);
    expect(isBsn("123456789")).toBe(false);
    expect(scrubText("My BSN is 111222333, order 123456789.")).toEqual({ text: "My BSN is [number removed], order 123456789.", removed: 1 });
    expect(scrubText("Call +31612345678 or 0612345678").removed).toBe(0);
  });
});

describe("roles", () => {
  it("keeps sending, the restricted list and approvals apart", () => {
    expect(can("AI_ASSISTANT", "reply")).toBe(false);
    expect(can("AI_ASSISTANT", "safety")).toBe(false);
    expect(can("IT_ADMIN", "pii")).toBe(false);
    expect(can("IT_ADMIN", "block:approve")).toBe(true);
    expect(can("SUPPORT_LEAD", "block:approve")).toBe(false);
    expect(can("SUPPORT_AGENT", "safety")).toBe(false);
  });
});
