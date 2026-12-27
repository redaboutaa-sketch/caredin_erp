// Stand-in for the CaredIn platform. Every person, institution, shift and
// invoice here is invented. In the real set-up this file is replaced by calls
// to the platform's support API (docs/07, prompts 12 and 13); the rest of the
// application only knows the functions exported from ./port.

export type CheckState = "ok" | "waiting" | "missing" | "rejected" | "expiring" | "n/a";

export interface Freelancer {
  id: string; type: "freelancer"; name: string; role: string; phone: string; email: string; region: string; sector: string;
  joinedAt: number; whatsappConsent: boolean; app: string;
  signup: { done: boolean; step?: string; missing?: string[] };
  checks: Record<"kvk" | "big" | "photo" | "identity", { state: CheckState; note?: string }>;
}
export interface Institution {
  id: string; type: "institution"; name: string; sector: string; region: string; joinedAt: number;
  contacts: { name: string; role: string; phone: string; email: string }[];
  feeInvoices: { number: string; period: string; hours: number; amountExclVat: string; state: "Unpaid" | "Paid" }[];
}
export type Account = Freelancer | Institution;

export interface Shift {
  id: string; institutionId: string; freelancerId: string | null; role: string; kind: string; place: string; address: string;
  start: number; end: number; status: "open" | "accepted" | "cancelled" | "no_checkin" | "completed" | "replaced";
  onsite: { name: string; phone: string };
  hours?: string; cancel?: string; replacement?: string;
  events: { at: number; text: string }[];
}
export interface Case {
  id: string; shiftId: string; type: "No-show" | "Hours"; openedAt: number; automatic: boolean; observed: string;
  freelancerSays: string | null; institutionSays: string | null; evidence: { at: number; text: string }[];
  decision: { at: number; outcome: string } | null;
}
export interface PendingCheck { id: string; accountId: string; kind: string; since: number }
export interface ProfessionalInvoice { freelancerId: string; shiftId: string; state: "Issued" | "Sent" | "Paid according to the institution" }

const MIN = 60_000, HOUR = 3_600_000, DAY = 86_400_000;

export function build(t0: number) {
  const mAgo = (m: number) => t0 - m * MIN, hAhead = (h: number) => t0 + h * HOUR, dAgo = (d: number) => t0 - d * DAY;
  const ok = { state: "ok" as const }, na = { state: "n/a" as const };
  const f = (id: string, name: string, role: string, n: string, region: string, sector: string, joined: number, wa: boolean, app: string,
    signup: Freelancer["signup"], checks: Freelancer["checks"]): Freelancer => ({
    id, type: "freelancer", name, role, phone: `+31 6 5550 ${n}`, email: `${name.toLowerCase().replace(/[^a-z]+/g, ".")}@example.nl`,
    region, sector, joinedAt: dAgo(joined), whatsappConsent: wa, app, signup, checks,
  });
  const accounts: Account[] = [
    f("f1", "Sanne de Vries", "Nurse (level 4)", "0141", "Zuid-Limburg", "Nursing home care", 210, true, "Android 2.8.0", { done: true }, { kvk: ok, big: ok, photo: ok, identity: ok }),
    f("f2", "Milan Jansen", "Carer (level 3 IG)", "0172", "Zuid-Limburg", "Home care", 4, false, "iPhone 2.8.1",
      { done: false, step: "KvK", missing: ["KvK extract is waiting for review", "Profile photo not uploaded yet"] },
      { kvk: { state: "waiting" }, big: na, photo: { state: "missing" }, identity: ok }),
    f("f3", "Fatima El Amrani", "Nurse (level 5)", "0118", "Zuid-Limburg", "Mental health care", 340, true, "iPhone 2.8.1", { done: true },
      { kvk: ok, big: { state: "expiring", note: "BIG registration expires in 9 days" }, photo: ok, identity: ok }),
    f("f4", "Tom Peeters", "Care assistant (level 2)", "0163", "Midden-Limburg", "Nursing home care", 9, true, "Android 2.8.1",
      { done: false, step: "Photo", missing: ["Profile photo rejected: upload a new one"] },
      { kvk: ok, big: na, photo: { state: "rejected", note: "Face not clearly visible" }, identity: ok }),
    f("f5", "Lotte Hermans", "Nurse (level 4)", "0109", "Midden-Limburg", "Home care", 400, true, "iPhone 2.8.1", { done: true }, { kvk: ok, big: ok, photo: ok, identity: ok }),
    f("f6", "Daan Willems", "Carer (level 3 IG)", "0155", "Zuid-Limburg", "Nursing home care", 120, true, "Android 2.7.4", { done: true }, { kvk: ok, big: na, photo: ok, identity: ok }),
    f("f7", "Noor Bakker", "Nurse (level 4)", "0190", "Noord-Limburg", "Hospital", 2, false, "iPhone 2.8.1",
      { done: false, step: "Rate", missing: ["Hourly rate not set", "KvK extract not uploaded", "Profile photo is waiting for review"] },
      { kvk: { state: "missing" }, big: ok, photo: { state: "waiting" }, identity: ok }),
    f("f8", "Jesse van Dijk", "Carer (level 3 IG)", "0127", "Zuid-Limburg", "Mental health care", 60, true, "Android 2.8.0", { done: true },
      { kvk: { state: "waiting", note: "New extract uploaded after address change" }, big: na, photo: ok, identity: ok }),
    { id: "i1", type: "institution", name: "Zorggroep Mergelland", sector: "Nursing home care", region: "Zuid-Limburg", joinedAt: dAgo(300),
      contacts: [
        { name: "Karin Smeets", role: "Planner", phone: "+31 43 555 0121", email: "k.smeets@mergelland.example" },
        { name: "Paul Geurts", role: "HR", phone: "+31 43 555 0122", email: "p.geurts@mergelland.example" },
        { name: "Ingrid Notten", role: "Finance", phone: "+31 43 555 0123", email: "i.notten@mergelland.example" }],
      feeInvoices: [
        { number: "CS2026-1018", period: "October 2026", hours: 328, amountExclVat: "984.00", state: "Unpaid" },
        { number: "CS2026-1016", period: "September 2026", hours: 296, amountExclVat: "888.00", state: "Paid" }] },
    { id: "i2", type: "institution", name: "GGZ Parkstad", sector: "Mental health care", region: "Zuid-Limburg", joinedAt: dAgo(180),
      contacts: [
        { name: "Ruud Claessen", role: "Planner", phone: "+31 45 555 0131", email: "r.claessen@ggzparkstad.example" },
        { name: "Yvonne Dassen", role: "Finance", phone: "+31 45 555 0132", email: "y.dassen@ggzparkstad.example" }],
      feeInvoices: [{ number: "CS2026-1021", period: "October 2026", hours: 176, amountExclVat: "528.00", state: "Paid" }] },
    { id: "i3", type: "institution", name: "Thuiszorg Maasvallei", sector: "Home care", region: "Midden-Limburg", joinedAt: dAgo(95),
      contacts: [{ name: "Els Verstappen", role: "Planner", phone: "+31 475 555 0141", email: "e.verstappen@maasvallei.example" }],
      feeInvoices: [{ number: "CS2026-1024", period: "October 2026", hours: 75, amountExclVat: "225.00", state: "Paid" }] },
  ];

  const linde = { name: "Hans Lemmens (evening lead)", phone: "+31 43 555 0128" };
  const ward = { name: "Mirjam Souren (ward lead)", phone: "+31 45 555 0137" };
  const route = { name: "Els Verstappen (planner)", phone: "+31 475 555 0141" };
  const ev = (at: number, text: string) => ({ at, text });
  const shifts: Shift[] = [
    { id: "S-2301", institutionId: "i1", freelancerId: null, role: "Carer (level 3 IG)", kind: "Night shift", place: "Woonzorg De Linde, wing B", address: "Lindelaan 12, Maastricht",
      start: hAhead(5), end: hAhead(13.5), status: "cancelled", onsite: linde, cancel: "By the freelancer, 6 hours before the start", replacement: "Requested, nobody yet",
      events: [ev(dAgo(6), "Shift posted"), ev(dAgo(5), "Accepted by a freelancer"), ev(mAgo(58), "Cancelled by the freelancer, 6 hours before the start"), ev(mAgo(55), "Replacement requested by the institution")] },
    { id: "S-2300", institutionId: "i2", freelancerId: "f8", role: "Carer (level 3 IG)", kind: "Day shift", place: "GGZ Parkstad, ward 3", address: "Parkweg 40, Heerlen",
      start: mAgo(48), end: hAhead(7.2), status: "no_checkin", onsite: ward,
      events: [ev(dAgo(8), "Shift posted"), ev(dAgo(7), "Accepted by the freelancer"), ev(mAgo(18), "Nobody checked in 30 minutes after the start: case opened automatically")] },
    { id: "S-2305", institutionId: "i1", freelancerId: "f1", role: "Nurse (level 4)", kind: "Evening shift", place: "Woonzorg De Linde, wing A", address: "Lindelaan 12, Maastricht",
      start: hAhead(31), end: hAhead(39), status: "accepted", onsite: linde, events: [ev(dAgo(3), "Shift posted"), ev(dAgo(2), "Accepted by the freelancer")] },
    { id: "S-2307", institutionId: "i2", freelancerId: "f3", role: "Nurse (level 5)", kind: "Day shift", place: "GGZ Parkstad, crisis unit", address: "Parkweg 40, Heerlen",
      start: hAhead(74), end: hAhead(82), status: "accepted", onsite: ward, events: [ev(dAgo(4), "Shift posted"), ev(dAgo(4), "Accepted by the freelancer")] },
    { id: "S-2310", institutionId: "i3", freelancerId: null, role: "Nurse (level 4)", kind: "Morning route", place: "Home care route Roermond-Zuid", address: "Start: Maasboulevard 3, Roermond",
      start: hAhead(98), end: hAhead(103), status: "open", onsite: route, events: [ev(dAgo(1), "Shift posted")] },
    { id: "S-2296", institutionId: "i1", freelancerId: "f1", role: "Nurse (level 4)", kind: "Day shift", place: "Woonzorg De Linde, wing A", address: "Lindelaan 12, Maastricht",
      start: dAgo(6.3), end: dAgo(6), status: "completed", onsite: linde, hours: "8.0 h submitted, day 6 of 7",
      events: [ev(dAgo(12), "Accepted by the freelancer"), ev(dAgo(6), "Hours submitted: 8.0 h"), ev(dAgo(1), "Day 5: reminder sent to the institution automatically")] },
    { id: "S-2299", institutionId: "i1", freelancerId: "f5", role: "Nurse (level 4)", kind: "Evening shift", place: "Woonzorg De Linde, wing B", address: "Lindelaan 12, Maastricht",
      start: dAgo(3.2), end: dAgo(2.9), status: "replaced", onsite: linde, hours: "8.0 h approved",
      events: [ev(dAgo(5), "First freelancer cancelled 40 hours before the start"), ev(dAgo(4.8), "Accepted by another freelancer"), ev(dAgo(2.5), "Hours approved")] },
    { id: "S-2290", institutionId: "i3", freelancerId: "f5", role: "Nurse (level 4)", kind: "Evening route", place: "Home care route Roermond-Oost", address: "Start: Maasboulevard 3, Roermond",
      start: dAgo(1.2), end: dAgo(1), status: "completed", onsite: route, hours: "5.0 h submitted, day 1 of 7",
      events: [ev(dAgo(6), "Accepted by the freelancer"), ev(dAgo(1), "Hours submitted: 5.0 h")] },
    { id: "S-2285", institutionId: "i3", freelancerId: "f1", role: "Nurse (level 4)", kind: "Morning route", place: "Home care route Roermond-Zuid", address: "Start: Maasboulevard 3, Roermond",
      start: dAgo(8.3), end: dAgo(8), status: "completed", onsite: route, hours: "6.5 h submitted, the institution says 5.5 h",
      events: [ev(dAgo(8), "Hours submitted: 6.5 h"), ev(dAgo(6), "Institution disagreed: case opened")] },
    { id: "S-2288", institutionId: "i2", freelancerId: "f8", role: "Carer (level 3 IG)", kind: "Day shift", place: "GGZ Parkstad, ward 3", address: "Parkweg 40, Heerlen",
      start: dAgo(12.3), end: dAgo(12), status: "completed", onsite: ward, hours: "8.0 h approved automatically after 7 days",
      events: [ev(dAgo(12), "Hours submitted: 8.0 h"), ev(dAgo(5), "Day 7: counted as approved automatically"), ev(dAgo(5), "Invoice issued by the freelancer")] },
  ];

  const cases: Case[] = [
    { id: "D-12", shiftId: "S-2300", type: "No-show", openedAt: mAgo(18), automatic: true, observed: "Nobody checked in 30 minutes after the start of the shift.",
      freelancerSays: null, institutionSays: "Nobody has arrived on ward 3. The night nurse is staying on for now.",
      evidence: [ev(dAgo(7), "Shift accepted in the app"), ev(mAgo(48), "Start time passed, no check-in registered"), ev(mAgo(18), "Signal \"nobody checked in\" received")], decision: null },
    { id: "D-11", shiftId: "S-2285", type: "Hours", openedAt: dAgo(6), automatic: false, observed: "The freelancer submitted 6.5 hours. The institution says 5.5 hours were worked.",
      freelancerSays: "Two extra clients were added to the route that morning. The planner asked me by phone.",
      institutionSays: "The planned route was 5.5 hours. We have no record of the extra clients.",
      evidence: [ev(dAgo(8.3), "Check-in 07:02 at the start address"), ev(dAgo(8), "Check-out 13:36"), ev(dAgo(6), "Institution rejected the hours with a comment")], decision: null },
    { id: "D-10", shiftId: "S-2288", type: "No-show", openedAt: dAgo(21), automatic: true, observed: "No check-in registered.",
      freelancerSays: "I was there, the app could not find my location in the basement.", institutionSays: "Confirmed, the full shift was worked.",
      evidence: [ev(dAgo(21), "No check-in registered"), ev(dAgo(20), "Institution confirmed attendance")],
      decision: { at: dAgo(19), outcome: "Shift counts as worked: both sides confirm, the check-in failed for a technical reason." } },
  ];

  const checks: PendingCheck[] = [
    { id: "K-34", accountId: "f8", kind: "KvK extract", since: dAgo(6) },
    { id: "K-31", accountId: "f2", kind: "KvK extract", since: dAgo(3) },
    { id: "K-30", accountId: "f3", kind: "BIG registration", since: dAgo(2) },
    { id: "K-33", accountId: "f7", kind: "Profile photo", since: dAgo(1) },
    { id: "K-32", accountId: "f4", kind: "Profile photo", since: mAgo(300) },
  ];

  // The platform does not see money move between an institution and a professional:
  // "paid" can only ever mean "the institution says so".
  const professionalInvoices: ProfessionalInvoice[] = [
    { freelancerId: "f8", shiftId: "S-2288", state: "Sent" },
    { freelancerId: "f5", shiftId: "S-2299", state: "Paid according to the institution" },
  ];

  return { accounts, shifts, cases, checks, professionalInvoices };
}
