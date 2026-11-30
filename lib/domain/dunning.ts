// Dunning of CaredIn's own receivables, mirroring the rules already live in
// the platform (lib/debiteuren.ts): reminder at due+1, notice at due+14,
// 14-day letter at due+28 with statutory collection costs, then a human
// decides on collection.

import { daysBetween } from "./money";

export type DunningPhase = "PAID" | "NOT_DUE" | "OVERDUE" | "REMINDED" | "NOTICE_SENT" | "FINAL_NOTICE_SENT" | "COLLECTION";

export interface DunningState {
  dueDate: string;
  paidAt: string | null;
  reminderAt: string | null;
  noticeAt: string | null;
  finalNoticeAt: string | null;
}

export function dunningPhase(s: DunningState, today: string): DunningPhase {
  if (s.paidAt) return "PAID";
  if (s.finalNoticeAt) return daysBetween(s.finalNoticeAt, today) >= 15 ? "COLLECTION" : "FINAL_NOTICE_SENT";
  if (s.noticeAt) return "NOTICE_SENT";
  if (s.reminderAt) return "REMINDED";
  return today > s.dueDate ? "OVERDUE" : "NOT_DUE";
}

export type DunningAction = "REMINDER" | "NOTICE" | "FINAL_NOTICE" | null;

export function nextDunningAction(s: DunningState, today: string): DunningAction {
  if (s.paidAt) return null;
  const late = daysBetween(s.dueDate, today);
  if (!s.reminderAt) return late >= 1 ? "REMINDER" : null;
  if (!s.noticeAt) return late >= 14 && daysBetween(s.reminderAt, today) >= 13 ? "NOTICE" : null;
  if (!s.finalNoticeAt) return late >= 28 && daysBetween(s.noticeAt, today) >= 14 ? "FINAL_NOTICE" : null;
  return null;
}

/** Statutory collection costs (Besluit vergoeding voor buitengerechtelijke incassokosten). */
export function collectionCostsCents(principalCents: number): number {
  const brackets: [number, number][] = [
    [250_000, 0.15],
    [250_000, 0.1],
    [500_000, 0.05],
    [19_000_000, 0.01],
    [Infinity, 0.005],
  ];
  let rest = principalCents;
  let cost = 0;
  for (const [size, rate] of brackets) {
    const part = Math.min(rest, size);
    cost += part * rate;
    rest -= part;
    if (rest <= 0) break;
  }
  return Math.min(Math.max(Math.round(cost), 4_000), 677_500);
}
