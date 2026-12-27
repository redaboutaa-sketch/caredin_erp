// Traffic light and reply deadline of a question.

import { workMinutes, type Schedule } from "./clock";

export type Colour = "red" | "orange" | "green" | "grey";
export const COLOURS: Colour[] = ["red", "orange", "green", "grey"];
export type Status = "new" | "progress" | "wait_customer" | "wait_it" | "solved";
export const WAITING: Status[] = ["wait_customer", "wait_it"];
export const STATUS_LABEL: Record<Status, string> = {
  new: "New", progress: "In progress", wait_customer: "Waiting on customer", wait_it: "Waiting on IT", solved: "Solved",
};

export interface Rules {
  open: Schedule;
  urgent: Schedule;
  /** Minutes to reply, per colour. */
  sla: Record<Colour, number>;
  /** A question about a shift that starts within this many hours is red. */
  shiftHours: number;
  /** Percentage of the deadline after which a question is shown as "at risk". */
  riskAt: number;
  /** Outside the urgent line, the lead is only alerted for a shift starting within this many hours. */
  afterHoursAlert: number;
}

export interface Topic { name: string; colour: Colour; noAi: boolean; restricted: boolean }

export interface LightInput {
  restricted: boolean;
  phoneMenu: number | null;
  topic: string | null;
  manualColour: Colour | null;
  shift: { start: number; end: number; status: string } | null;
}

export function autoColour(q: LightInput, now: number, rules: Rules, topics: Topic[]): { colour: Colour; why: string } {
  if (q.restricted) return { colour: "red", why: "Safety or fraud: always red, restricted list" };
  if (q.phoneMenu === 9) return { colour: "red", why: "Caller chose phone option 9 (shift today or tomorrow)" };
  const sh = q.shift;
  if (sh && sh.status !== "completed") {
    const hours = (sh.start - now) / 3_600_000;
    if (hours <= rules.shiftHours && sh.end > now - 2 * 3_600_000) {
      return { colour: "red", why: hours > 0 ? `Shift starts within ${rules.shiftHours} hours` : "Shift is running now" };
    }
  }
  const t = topics.find((x) => x.name === q.topic);
  if (t) return { colour: t.colour, why: `Topic "${t.name}" is ${t.colour} by default` };
  return { colour: "green", why: "No rule matched: default green" };
}

export function colourOf(q: LightInput, now: number, rules: Rules, topics: Topic[]): Colour {
  return q.manualColour ?? autoColour(q, now, rules, topics).colour;
}

/** Red runs on the urgent line, orange and green on opening hours, grey on calendar time. */
export function scheduleFor(colour: Colour, rules: Rules): Schedule | null {
  return colour === "red" ? rules.urgent : colour === "grey" ? null : rules.open;
}

export interface ClockState { usedMin: number; since: number | null }

export function usedMinutes(clock: ClockState, colour: Colour, now: number, rules: Rules): number {
  return clock.usedMin + (clock.since ? workMinutes(clock.since, now, scheduleFor(colour, rules)) : 0);
}

export type SlaState = "ok" | "risk" | "late" | "paused" | "done";

export function sla(status: Status, clock: ClockState, colour: Colour, now: number, rules: Rules): { target: number; used: number; left: number; state: SlaState } {
  const target = rules.sla[colour];
  const used = usedMinutes(clock, colour, now, rules);
  let state: SlaState = "ok";
  if (status === "solved") state = "done";
  else if (WAITING.includes(status) || !clock.since) state = "paused";
  else if (used >= target) state = "late";
  else if (used >= (target * rules.riskAt) / 100) state = "risk";
  return { target, used, left: target - used, state };
}

/** Inbox order: red first; late and at-risk questions move up; then the least time left. */
export function priority(colour: Colour, s: { state: SlaState; left: number }): [number, number, number] {
  const rank = COLOURS.indexOf(colour);
  return [rank - (s.state === "late" ? 1 : s.state === "risk" ? 0.5 : 0), rank, s.state === "paused" || s.state === "done" ? 1e9 : s.left];
}
