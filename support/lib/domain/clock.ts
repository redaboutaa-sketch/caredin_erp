// Reply clock. Everything is computed on the server in Dutch local time, so the
// result does not depend on where the agent's browser is, and public holidays
// are closed days for the normal opening hours.

export interface Schedule {
  /** 0 = Sunday ... 6 = Saturday */
  days: number[];
  from: string;
  to: string;
  closedOnHolidays: boolean;
}

const TZ = "Europe/Amsterdam";
const MIN = 60_000;
const fmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
});

const hm = (s: string) => { const [h, m] = s.split(":").map(Number); return h * 60 + m; };
const pad = (n: number) => String(n).padStart(2, "0");

/** The Dutch local date and minute of the day of an instant. */
export function zoned(ms: number): { y: number; m: number; d: number; min: number; date: string; dow: number } {
  const p: Record<string, number> = {};
  for (const part of fmt.formatToParts(new Date(ms))) if (part.type !== "literal") p[part.type] = Number(part.value);
  return {
    y: p.year, m: p.month, d: p.day, min: p.hour * 60 + p.minute,
    date: `${p.year}-${pad(p.month)}-${pad(p.day)}`,
    dow: new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay(),
  };
}

/** The instant of a Dutch local date and minute of the day (summer and winter time included). */
export function fromZoned(y: number, m: number, d: number, min: number): number {
  const wanted = Date.UTC(y, m - 1, d, 0, min);
  let guess = wanted;
  for (let i = 0; i < 2; i++) {
    const z = zoned(guess);
    guess -= Date.UTC(z.y, z.m - 1, z.d, 0, z.min) - wanted;
  }
  return guess;
}

function easter(y: number): [number, number] {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return [month, day];
}

/**
 * Dutch public holidays on which the desk is closed: New Year, Easter Monday,
 * King's Day, Ascension Day, Whit Monday, Christmas Day and Boxing Day.
 * Good Friday and Liberation Day are not included; that is a decision for CaredIn.
 */
export function holidays(y: number): Set<string> {
  const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  const [em, ed] = easter(y);
  const sunday = Date.UTC(y, em - 1, ed);
  const day = 86_400_000;
  const kings = new Date(Date.UTC(y, 3, 27)).getUTCDay() === 0 ? Date.UTC(y, 3, 26) : Date.UTC(y, 3, 27);
  return new Set([
    `${y}-01-01`, iso(sunday + day), iso(kings), iso(sunday + 39 * day), iso(sunday + 50 * day), `${y}-12-25`, `${y}-12-26`,
  ]);
}

const holidayCache = new Map<number, Set<string>>();
function isHoliday(y: number, date: string): boolean {
  if (!holidayCache.has(y)) holidayCache.set(y, holidays(y));
  return holidayCache.get(y)!.has(date);
}

function openOn(s: Schedule, y: number, m: number, d: number): boolean {
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  if (!s.days.includes(dow)) return false;
  return !(s.closedOnHolidays && isHoliday(y, `${y}-${pad(m)}-${pad(d)}`));
}

/** Minutes between two instants that fall inside the schedule. Without a schedule: calendar time. */
export function workMinutes(a: number, b: number, s: Schedule | null): number {
  if (b <= a) return 0;
  if (!s) return (b - a) / MIN;
  const first = zoned(a);
  let total = 0;
  for (let day = Date.UTC(first.y, first.m - 1, first.d); ; day += 86_400_000) {
    const dt = new Date(day);
    const [y, m, d] = [dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate()];
    const start = fromZoned(y, m, d, hm(s.from));
    if (start >= b) break;
    if (!openOn(s, y, m, d)) continue;
    const lo = Math.max(a, start), hi = Math.min(b, fromZoned(y, m, d, hm(s.to)));
    if (hi > lo) total += (hi - lo) / MIN;
  }
  return total;
}

export function isOpen(s: Schedule, ms: number): boolean {
  const z = zoned(ms);
  return openOn(s, z.y, z.m, z.d) && z.min >= hm(s.from) && z.min < hm(s.to);
}

export function formatMinutes(min: number): string {
  const m = Math.max(0, Math.round(min));
  if (m < 60) return `${m} min`;
  if (m < 1440) return `${Math.floor(m / 60)} h ${pad(m % 60)} min`;
  return `${Math.floor(m / 1440)} d ${Math.floor((m % 1440) / 60)} h`;
}

/** Dutch local date and time, for display. */
export function formatLocal(ms: number): string {
  const z = zoned(ms);
  return `${z.date} ${pad(Math.floor(z.min / 60))}:${pad(z.min % 60)}`;
}
