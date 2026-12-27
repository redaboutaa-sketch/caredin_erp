"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { resetDemo } from "@/lib/bootstrap";
import { get } from "@/lib/db";
import type { Colour, Status } from "@/lib/domain/light";
import { can } from "@/lib/domain/permissions";
import { currentUser } from "@/lib/session";
import { decideBlock, requestBlock, useButton } from "@/lib/services/actions";
import { demoOffset, setSetting } from "@/lib/services/core";
import { LanguageBlocked, note, raiseAlerts, receive, reply, setColour, setStatus } from "@/lib/services/questions";

const s = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const safeBack = (p: string) => (p.startsWith("/") && !p.startsWith("//") ? p : "/");

/** Runs one action and returns to the page with what happened. */
async function done(back: string, fn: () => Promise<string | void>): Promise<never> {
  let query: string;
  try {
    query = `ok=${encodeURIComponent((await fn()) ?? "Done.")}`;
  } catch (e) {
    if (e instanceof LanguageBlocked) query = "blocked=1";
    else query = `error=${encodeURIComponent(e instanceof Error ? e.message : "Something went wrong.")}`;
  }
  revalidatePath("/", "layout");
  redirect(`${back}${back.includes("?") ? "&" : "?"}${query}`);
}

export async function switchUser(fd: FormData) {
  (await cookies()).set("support_user", s(fd, "user"), { httpOnly: true, sameSite: "lax", path: "/" });
  redirect(safeBack(s(fd, "back")));
}

export async function sendReply(fd: FormData) {
  const id = Number(s(fd, "id")), me = await currentUser();
  await done(`/q/${id}`, async () => {
    await reply(me, id, s(fd, "body"), s(fd, "then") === "wait_customer" ? "wait_customer" : "progress");
    return "Reply sent. The clock is back to zero.";
  });
}

export async function addNote(fd: FormData) {
  const id = Number(s(fd, "id")), me = await currentUser();
  await done(`/q/${id}`, async () => { await note(me, id, s(fd, "body")); return "Note saved. Customers never see notes."; });
}

export async function changeStatus(fd: FormData) {
  const id = Number(s(fd, "id")), me = await currentUser();
  await done(`/q/${id}`, async () => { await setStatus(me, id, s(fd, "status") as Status, s(fd, "topic") || undefined); return "Status changed."; });
}

export async function changeColour(fd: FormData) {
  const id = Number(s(fd, "id")), me = await currentUser();
  await done(`/q/${id}`, async () => { await setColour(me, id, (s(fd, "colour") || null) as Colour | null); return "Colour changed."; });
}

export async function pressButton(fd: FormData) {
  const id = Number(s(fd, "id")), me = await currentUser();
  await done(`/q/${id}`, () => useButton(me, id, s(fd, "button")));
}

export async function askBlock(fd: FormData) {
  const id = Number(s(fd, "id")), me = await currentUser();
  await done(`/q/${id}`, async () => { await requestBlock(me, id, s(fd, "reason")); return "Request sent to IT. Nothing is blocked yet."; });
}

export async function decideBlockRequest(fd: FormData) {
  const me = await currentUser();
  await done("/approvals", async () => { const decision = s(fd, "decision");
    // An unclear answer must never count as a refusal or an approval.
    if (decision !== "approve" && decision !== "refuse") throw new Error("Choose approve or refuse.");
    await decideBlock(me, s(fd, "id"), decision === "approve");
    return decision === "approve" ? "Block approved." : "Request refused."; });
}

// ---- demo controls: these stand in for the channels and for time passing ----

async function requireDemo() {
  const me = await currentUser();
  if (!can(me.role, "demo")) throw new Error("This role may not use the demo controls.");
}

export async function simulateIncoming(fd: FormData) {
  let target = "/demo", query: string;
  try {
    await requireDemo();
    const me = await currentUser();
    const account = s(fd, "account");
    const { id, removed } = await receive({
      channel: s(fd, "channel") || "chat", subject: s(fd, "subject"), text: s(fd, "text") || "(empty message)", questionId: Number(s(fd, "question")) || undefined,
      accountId: account || null, senderName: account ? undefined : s(fd, "sender") || "Unknown sender", senderVia: account ? undefined : "Demo",
      topic: s(fd, "topic") || null, shiftId: s(fd, "shift") || null, phoneMenu: s(fd, "menu9") ? 9 : null,
      attachments: s(fd, "attachment") ? [s(fd, "attachment")] : [],
    });
    const restricted = !!(await get<{ restricted: number }>("SELECT restricted FROM questions WHERE id = ?", id))?.restricted;
    // Someone who may not see the restricted list is not led to a question on it.
    if (!restricted || can(me.role, "safety")) target = `/q/${id}`;
    query = `ok=${encodeURIComponent(`Message received${restricted ? " on the restricted list" : ` as question #${id}`}.${removed ? ` The documents rule deleted ${removed} item(s).` : ""}`)}`;
  } catch (e) {
    query = `error=${encodeURIComponent(e instanceof Error ? e.message : "Something went wrong.")}`;
  }
  revalidatePath("/", "layout");
  redirect(`${target}?${query}`);
}

export async function moveClock(fd: FormData) {
  await done("/demo", async () => {
    await requireDemo();
    const minutes = Number(s(fd, "minutes"));
    const next = minutes === 0 ? 0 : (await demoOffset()) + minutes;
    await setSetting("demo_offset_min", String(next));
    await raiseAlerts();
    return minutes === 0 ? "The demo clock is back to the real time." : `The demo clock moved ${minutes} minutes forward.`;
  });
}

export async function resetDemoData() {
  await done("/", async () => { await requireDemo(); await resetDemo(); return "The demonstration is back to its starting point."; });
}
