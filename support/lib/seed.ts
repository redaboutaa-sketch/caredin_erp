// Demonstration data. Every name, number and message is invented.

import { newId, run } from "./db";
import { DEFAULT_RULES, setSetting } from "./services/core";

const MIN = 60_000, DAY = 1440;

const USERS: [string, string, string][] = [
  ["u_lead", "Robin (support lead)", "SUPPORT_LEAD"],
  ["u_agent", "Sam (support agent)", "SUPPORT_AGENT"],
  ["u_it", "Alex (IT admin)", "IT_ADMIN"],
  ["u_ai", "AI assistant", "AI_ASSISTANT"],
];

// name, colour, no AI draft, restricted list
const TOPICS: [string, string, number, number][] = [
  ["Shift at risk", "red", 0, 0], ["No-show", "red", 1, 0], ["Access on site (locked door)", "red", 0, 0], ["Safety or fraud", "red", 1, 1],
  ["Hours", "orange", 1, 0], ["Invoice", "orange", 1, 0], ["Check blocks work", "orange", 0, 0], ["Cancellation", "orange", 0, 0], ["Dispute", "orange", 1, 0],
  ["Login", "green", 0, 0], ["Sign-up", "green", 0, 0], ["How the platform works", "green", 0, 0], ["Wet DBA question", "green", 1, 0], ["Rate", "green", 1, 0], ["Bug in the app", "green", 0, 0],
  ["Idea or wish", "grey", 0, 0],
];

// The amount of the platform fee is left out on purpose: it is an open question
// (docs/08, F7), and a wrong price in a canned reply would be sent many times.
export const REPLIES: [number, string, string, string, string][] = [
  [1, "Can't log in: new login link", "Login", "Hi {name}, I just sent a new login link to your email address. Open it on the phone where the app is installed. Let me know if it works!", "Dear {name}, a new login link has been sent to your email address. Please open it on the device where you use Caredin."],
  [2, "Why can't I see any shifts?", "Sign-up", "Hi {name}, you'll see shifts as soon as your profile is complete. I just sent you the list of what is still missing. Once those steps are done, shifts in your area appear automatically.", "Dear {name}, shifts become visible once the profile is complete. We have sent an overview of the steps that are still open."],
  [3, "Check is waiting for review", "Check blocks work", "Hi {name}, your document is with us and is waiting for a manual review. I can't give you a date, but you'll get a message the moment it's done.", "Dear {name}, the document has been received and is waiting for a manual review. You will receive a message as soon as the review is complete."],
  [4, "Profile photo rejected", "Check blocks work", "Hi {name}, your profile photo was not accepted. You can upload a new one in the app under Profile. Tip: face clearly visible, plain background.", "Dear {name}, the profile photo was not accepted. A new photo can be uploaded in the app under Profile."],
  [5, "Documents only through the secure upload", "How the platform works", "Hi {name}, for your privacy we don't accept ID documents, VOG or BIG papers through this channel, so I removed the file. I sent you the link to the secure upload in the app.", "Dear {name}, for privacy reasons we do not accept identity documents through this channel. The file has been removed. Please use the secure upload in the app; the link has been sent to you."],
  [6, "Hours not approved yet", "Hours", "Hi {name}, your hours are with the institution. They have 7 days to approve them. If they don't respond, the hours count as approved automatically after day 7.", "Dear {name}, submitted hours can be approved for 7 days. After day 7 they count as approved automatically."],
  [7, "Hours reminder sent to the institution", "Hours", "Hi {name}, I just sent the institution a reminder to look at your hours. You will see the status change in the app.", "Dear {name}, this is a reminder that hours are waiting for your approval in Caredin. You can approve or respond in the app."],
  [8, "Hours approved automatically after 7 days", "Hours", "Hi {name}, the institution did not respond in the 7 days it had, so your hours now count as approved. Your invoice is created from them.", "Dear {name}, the hours for this shift were not reviewed in the 7 days available and now count as approved, as described in the terms."],
  [9, "Where is my invoice?", "Invoice", "Hi {name}, your invoice is created as soon as your hours are approved and you agree to it. You can find it in the app under Invoices.", "Dear {name}, the invoice is available in Caredin under Invoices."],
  [10, "The platform fee invoice explained", "Invoice", "Hi {name}, Caredin charges the institution a platform fee for the hours worked. That is separate from your own invoice to the institution.", "Dear {name}, Caredin charges a platform fee for the hours worked through the platform. This is separate from the invoices that freelancers send you directly. The specification per shift is in your dossier in Caredin."],
  [11, "Shift cancelled within 24 hours", "Cancellation", "Hi {name}, I see the shift was cancelled less than 24 hours before the start. The platform makes it possible to request a replacement right away; the institution has been informed.", "Dear {name}, this shift was cancelled less than 24 hours before the start. You can request a replacement in Caredin; freelancers who match the shift are notified and respond themselves."],
  [12, "Nobody checked in: what happens now", "No-show", "Hi {name}, the app registered no check-in for your shift. A case has been opened so you can tell your side. Please respond in the app.", "Dear {name}, no check-in was registered for this shift. A case has been opened. Both parties can respond in Caredin."],
  [13, "Replacement requested", "Shift at risk", "Hi {name}, a replacement has been requested for this shift. Freelancers who match the shift get a notification and respond themselves.", "Dear {name}, a replacement has been requested. Freelancers who match the shift are notified and respond themselves. You will see every response in Caredin."],
  [14, "Case opened: please respond", "Dispute", "Hi {name}, a case has been opened about your shift. You can give your response and add evidence in the app. Both sides get the same information.", "Dear {name}, a case has been opened about this shift. Please respond in Caredin. Both parties receive the same information."],
  [15, "What does Caredin do about the Wet DBA?", "Wet DBA question", "Hi {name}, Caredin is built so that you work as an independent entrepreneur: you choose your shifts, set your own rate and send your own invoice. That helps limit risks. It is not legal advice.", "Dear {name}, Caredin is designed so that freelancers choose their own shifts, set their own rate and invoice you directly. This helps limit risks under the Wet DBA. It does not replace legal advice."],
  [16, "We don't advise on rates", "Rate", "Hi {name}, you set your own rate; Caredin does not give rate advice. In the app you can negotiate directly with the institution.", "Dear {name}, rates are agreed directly between you and the freelancer. Caredin does not advise on rates."],
  [17, "How does signing up work?", "Sign-up", "Hi {name}, nice that you want to join! Download the app, create your account and follow the steps (KvK, photo and, if it applies, BIG). You see shifts once your profile is complete.", "Dear {name}, thank you for your interest. You can create an account for your organisation on caredin.nl. After that you can post shifts straight away."],
  [18, "Link your social account: what is your email?", "Sign-up", "Hi {name}, happy to help! Which email address do you use (or want to use) for Caredin? Then I can find your account.", "Dear {name}, thank you for your message. Which email address may we use to link this conversation to your organisation?"],
  [19, "Thanks for your idea or bug report", "Idea or wish", "Hi {name}, thanks for telling us! I added it to our improvement list. You'll hear from us when something changes.", "Dear {name}, thank you for your feedback. It has been added to our improvement list and you will be informed when there is news."],
  [20, "Our own invoice is still open", "Invoice", "Not applicable for freelancers.", "Dear {name}, our invoice for the platform fee is still open. Could you let us know when it is scheduled for payment, or what is missing for you to process it?"],
];

interface Msg { ago: number; kind: "in" | "out" | "note" | "sys" | "signal"; ch?: string; text: string; by?: string; files?: [string, boolean][] }
interface Q {
  id: number; acc?: string; contact?: number; sender?: [string, string]; ch: string; subject: string; topic: string; shift?: string;
  menu?: number; restricted?: boolean; status?: string; ago: number; used: number; running?: boolean; firstReply?: number; solved?: number; closedTopic?: string; msgs: Msg[];
}

const QUESTIONS: Q[] = [
  { id: 1048, acc: "i1", ch: "phone", subject: "Tonight's night shift at De Linde was cancelled", topic: "Shift at risk", shift: "S-2301", menu: 9, ago: 58, used: 23, running: true, msgs: [
    { ago: 58, kind: "signal", ch: "app", text: "Signal from the app: shift S-2301 cancelled by the freelancer, 6 hours before the start. Question created automatically." },
    { ago: 55, kind: "signal", ch: "app", text: "Signal from the app: replacement requested by the institution. Nobody has accepted yet." },
    { ago: 31, kind: "in", ch: "phone", text: "Missed call, menu option 9. Voicemail as text: \"Karin from Mergelland here. Our night shift for tonight was cancelled, wing B is one carer short. I requested a replacement but nobody responded. Can you call me back?\"" },
    { ago: 12, kind: "in", ch: "whatsapp", text: "Hi, Karin again. Still nobody for tonight 23:00. Is there anything else we can do in the app?" }] },
  { id: 1047, acc: "i2", ch: "app", subject: "Nobody checked in for the day shift on ward 3", topic: "No-show", shift: "S-2300", ago: 18, used: 14, running: true, msgs: [
    { ago: 18, kind: "signal", ch: "app", text: "Signal from the app: nobody checked in for shift S-2300, 30 minutes after the start. Case D-12 opened automatically." },
    { ago: 9, kind: "in", ch: "chat", text: "Nobody has arrived on ward 3. The night nurse is staying on for now. Can you reach him?" }] },
  { id: 1046, acc: "f5", ch: "phone", subject: "Unsafe situation during the evening route", topic: "Safety or fraud", shift: "S-2290", restricted: true, status: "progress", ago: 95, used: 12, running: true, firstReply: 80, msgs: [
    { ago: 95, kind: "in", ch: "phone", text: "Call, 6 min. The freelancer reports that a family member of a client behaved in a threatening way at the door during the evening route. She left and informed the planner." },
    { ago: 80, kind: "out", ch: "phone", by: "u_lead", text: "Called back. She is safe. Agreed that she writes down what happened and that we contact the institution today." },
    { ago: 78, kind: "note", by: "u_lead", text: "Follow the steps for an incident on site (still to be checked by the lawyer). No details about the client in this system." },
    { ago: 14, kind: "in", ch: "whatsapp", text: "I wrote it down. Should I send it to you or to the institution?" }] },
  { id: 1045, acc: "f1", ch: "chat", subject: "My hours from last week are still not approved", topic: "Hours", shift: "S-2296", ago: 105, used: 70, running: true, msgs: [
    { ago: 105, kind: "in", ch: "chat", text: "Hi! My hours for last Thursday at De Linde are still on 'submitted'. It's been almost a week. Do I need to do something?" }] },
  { id: 1044, acc: "i1", contact: 2, ch: "email", subject: "Question about your invoice CS2026-1018", topic: "Invoice", ago: 160, used: 96, running: true, msgs: [
    { ago: 160, kind: "in", ch: "email", text: "Dear Caredin,\n\nWe received invoice CS2026-1018 for 328 hours. Our own count is 312. Could you send the specification per shift?\n\nKind regards,\nIngrid Notten", files: [["invoice-CS2026-1018.pdf", false]] }] },
  { id: 1043, acc: "f4", ch: "whatsapp", subject: "Photo rejected, and I have a shift offer waiting", topic: "Check blocks work", status: "wait_customer", ago: 320, used: 0, firstReply: 290, msgs: [
    { ago: 320, kind: "in", ch: "whatsapp", text: "Hey, my photo got rejected?? I have an institution that wants me for Saturday. Here is my passport so you can see it is really me.", files: [["identity document (deleted)", true]] },
    { ago: 320, kind: "sys", text: "Documents rule: one item looked like an identity document or a citizen service number and was deleted before storage. The link to the secure upload in the app was sent (demo: nothing was really sent)." },
    { ago: 290, kind: "out", ch: "whatsapp", by: "u_lead", text: "Hi Tom, your profile photo was not accepted. You can upload a new one in the app under Profile. Tip: face clearly visible, plain background. For your privacy I removed the passport photo; we never need it through WhatsApp." },
    { ago: 288, kind: "sys", text: "Status: progress → wait_customer · clock stopped" }] },
  { id: 1042, acc: "f2", ch: "chat", subject: "Why can't I see any shifts?", topic: "Sign-up", ago: 52, used: 40, running: true, msgs: [
    { ago: 52, kind: "in", ch: "chat", text: "I signed up 4 days ago but the shifts screen is completely empty. Is there no work in Heerlen?" }] },
  { id: 1041, sender: ["@noor.zorgt", "Instagram"], ch: "meta", subject: "Instagram: saw your ad, how do I get started?", topic: "Sign-up", ago: 170, used: 150, running: true, msgs: [
    { ago: 170, kind: "in", ch: "meta", text: "Hi! I saw your ad. I started signing up but got stuck at the rate part. What should I fill in?" }] },
  { id: 1040, acc: "i2", ch: "email", subject: "Are we DBA-proof when we use Caredin?", topic: "Wet DBA question", ago: 260, used: 200, running: true, msgs: [
    { ago: 260, kind: "in", ch: "email", text: "Hello,\n\nOur board asks whether hiring through Caredin means we are covered for the Wet DBA. Can you confirm that in writing?\n\nRegards,\nRuud Claessen" }] },
  { id: 1039, acc: "f3", ch: "whatsapp", subject: "Can't log in, the link has expired", topic: "Login", ago: 16, used: 15, running: true, msgs: [
    { ago: 16, kind: "in", ch: "whatsapp", text: "Good morning, I cannot get into the app. It says the link has expired. I want to check my shift for Friday." }] },
  { id: 1038, sender: ["Marieke Hendrix", "LinkedIn"], ch: "linkedin", subject: "LinkedIn: information for our care group", topic: "How the platform works", ago: 120, used: 95, running: true, msgs: [
    { ago: 120, kind: "in", ch: "linkedin", text: "Good afternoon, we work with about 30 freelancers per month through several agencies. I would like to understand how Caredin differs and what it costs. Who can I speak to?" }] },
  { id: 1037, acc: "f1", ch: "chat", subject: "App closes when I add a photo to my hours", topic: "Bug in the app", status: "wait_it", ago: 2 * DAY, used: 0, firstReply: 2 * DAY - 25, msgs: [
    { ago: 2 * DAY, kind: "in", ch: "chat", text: "Every time I try to add a photo of my signed hours sheet the app just closes." },
    { ago: 2 * DAY - 25, kind: "out", ch: "chat", by: "u_lead", text: "Hi Sanne, thanks for telling us. I passed this on to our IT team with your app version. You can submit your hours without the photo in the meantime." },
    { ago: 2 * DAY - 26, kind: "sys", text: "Status: progress → wait_it · clock stopped" }] },
  { id: 1036, acc: "f5", ch: "chat", subject: "Idea: export my shifts to my calendar", topic: "Idea or wish", ago: 2 * DAY, used: 2 * DAY, running: true, msgs: [
    { ago: 2 * DAY, kind: "in", ch: "chat", text: "Would be great if I could put my accepted shifts straight into my phone calendar." }] },
  { id: 1030, acc: "f6", ch: "whatsapp", subject: "Where can I find my invoice for last week?", topic: "Invoice", status: "solved", closedTopic: "Invoice", ago: 3 * DAY, used: 38, firstReply: 3 * DAY - 38, solved: 3 * DAY - 44, msgs: [
    { ago: 3 * DAY, kind: "in", ch: "whatsapp", text: "Where do I find my invoice for last week?" },
    { ago: 3 * DAY - 38, kind: "out", ch: "whatsapp", by: "u_lead", text: "Hi Daan, your invoice is created as soon as your hours are approved. You can find it in the app under Invoices." },
    { ago: 3 * DAY - 44, kind: "sys", text: "Status: progress → solved" }] },
];

// type, entity, question, detail: identifiers and statuses only
const SIGNALS: [number, string, string, number | null, string][] = [
  [18, "shift.no_checkin", "S-2300", 1047, "30 minutes after the start · case D-12 opened"],
  [40, "registration.expiring", "f3", null, "BIG registration, 9 days left · shift S-2307 scheduled"],
  [55, "replacement.requested", "S-2301", 1048, "nobody accepted yet"],
  [58, "shift.cancelled", "S-2301", 1048, "by the freelancer · 6 hours before the start"],
  [300, "check.rejected", "f4", 1043, "profile photo"],
  [1 * DAY, "declaration.reminded", "S-2296", 1045, "day 5 · reminder sent to the institution"],
  [1 * DAY, "shift.posted", "S-2310", null, "institution i3"],
  [2 * DAY, "onboarding.stalled", "f7", null, "step: rate"],
  [5 * DAY, "declaration.auto_approved", "S-2288", null, "day 7"],
];

export async function seed(t0: number): Promise<void> {
  await setSetting("demo_t0", String(t0));
  await setSetting("demo_offset_min", "0");
  await setSetting("rules", JSON.stringify(DEFAULT_RULES));
  for (const [id, name, role] of USERS) await run("INSERT INTO users (id, name, role) VALUES (?, ?, ?)", id, name, role);
  for (const [i, [name, colour, noAi, restricted]] of TOPICS.entries()) await run("INSERT INTO topics (name, colour, no_ai, restricted, position) VALUES (?, ?, ?, ?, ?)", name, colour, noAi, restricted, i);
  for (const r of REPLIES) await run("INSERT INTO canned_replies (id, title, topic, informal, business) VALUES (?, ?, ?, ?, ?)", ...r);
  const at = (ago: number) => t0 - ago * MIN;
  for (const q of QUESTIONS) {
    await run(
      `INSERT INTO questions (id, account_id, contact_index, sender_name, sender_via, channel, subject, topic_suggested, topic, status, shift_id, restricted, phone_menu,
         received_at, first_reply_at, solved_at, clock_used_min, clock_since, alerted)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
      q.id, q.acc ?? null, q.contact ?? 0, q.sender?.[0] ?? null, q.sender?.[1] ?? null, q.ch, q.subject, q.topic, q.closedTopic ?? null, q.status ?? "new", q.shift ?? null,
      q.restricted ? 1 : 0, q.menu ?? null, at(q.ago), q.firstReply ? at(q.firstReply) : null, q.solved ? at(q.solved) : null, q.used, q.running ? t0 : null);
    for (const m of q.msgs) {
      const id = newId("msg");
      await run("INSERT INTO messages (id, question_id, at, kind, channel, body, author_id) VALUES (?, ?, ?, ?, ?, ?, ?)", id, q.id, at(m.ago), m.kind, m.ch ?? null, m.text, m.by ?? null);
      for (const [name, removed] of m.files ?? []) await run("INSERT INTO attachments (id, message_id, name, removed) VALUES (?, ?, ?, ?)", newId("att"), id, name, removed ? 1 : 0);
    }
  }
  for (const [ago, type, entity, qid, detail] of SIGNALS) await run("INSERT INTO signals (id, at, type, entity_id, question_id, detail) VALUES (?, ?, ?, ?, ?, ?)", newId("sig"), at(ago), type, entity, qid, detail);
}
