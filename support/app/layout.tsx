import "./globals.css";
import type { Metadata } from "next";
import { all, get } from "@/lib/db";
import { can, ROLE_LABEL } from "@/lib/domain/permissions";
import { formatLocal } from "@/lib/domain/clock";
import { currentUser } from "@/lib/session";
import { demoOffset, now } from "@/lib/services/core";
import { listQuestions } from "@/lib/services/questions";
import { Nav } from "@/components/Nav";
import { UserSwitch } from "@/components/UserSwitch";

export const metadata: Metadata = { title: "CaredIn Support (demo)", description: "Support desk demonstration on fictitious data." };
export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const me = await currentUser();
  const open = await listQuestions(me, { open: true });
  const red = open.filter((q) => q.colour === "red").length;
  const pending = (await get<{ n: number }>("SELECT COUNT(*) AS n FROM block_requests WHERE decision IS NULL"))?.n ?? 0;
  const restricted = can(me.role, "safety") ? (await get<{ n: number }>("SELECT COUNT(*) AS n FROM questions WHERE restricted = 1 AND status <> 'solved'"))?.n ?? 0 : 0;
  const groups = [
    { title: "Work", items: [
      { href: "/", label: "Today" },
      { href: "/inbox", label: "Inbox", count: open.length, hot: red > 0 },
      ...(can(me.role, "safety") ? [{ href: "/safety", label: "Safety and fraud", count: restricted, hot: true }] : []),
    ] },
    { title: "From the platform", items: [
      { href: "/customers", label: "Customers" }, { href: "/shifts", label: "Shifts" }, { href: "/cases", label: "Cases" },
      { href: "/checks", label: "Checks" }, { href: "/signals", label: "Signals" },
    ] },
    { title: "Rules and records", items: [
      { href: "/replies", label: "Replies" }, { href: "/approvals", label: "Block requests", count: pending },
      { href: "/settings", label: "Rules" }, ...(can(me.role, "audit:read") ? [{ href: "/log", label: "Log" }] : []),
      ...(can(me.role, "demo") ? [{ href: "/demo", label: "Demo controls" }] : []),
    ] },
  ];
  const users = await all<{ id: string; name: string }>("SELECT id, name FROM users WHERE active = 1 ORDER BY id");
  const offset = await demoOffset();
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=DM+Sans:opsz,wght@9..40,400;9..40,500;9..40,600&family=DM+Mono:wght@400;500&family=Fraunces:opsz,wght@9..144,600&display=swap" />
      </head>
      <body>
        <div className="shell">
          <aside className="rail">
            <div className="brand">CaredIn Support<small>Demo · fictitious data</small></div>
            <Nav groups={groups} />
            <div className="who">
              <UserSwitch users={users} current={me.id} />
              <div>{ROLE_LABEL[me.role]}</div>
              <div>Dutch time: {formatLocal(await now())}{offset ? ` (demo clock +${offset} min)` : ""}</div>
            </div>
          </aside>
          <main className="main">
            <div className="banner" role="note"><strong>Demonstration.</strong> Every person, institution, shift and message here is invented. Nothing is sent to anyone. Do not enter real data.</div>
            {children}
          </main>
        </div>
      </body>
    </html>
  );
}
