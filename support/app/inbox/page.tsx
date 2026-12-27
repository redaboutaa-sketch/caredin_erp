import Link from "next/link";
import { COLOURS, STATUS_LABEL } from "@/lib/domain/light";
import { can } from "@/lib/domain/permissions";
import { currentUser } from "@/lib/session";
import { CHANNELS, listQuestions } from "@/lib/services/questions";
import { Head, QuestionRows } from "@/components/ui";

type SP = { colour?: string; status?: string; channel?: string; q?: string; sla?: string; unlinked?: string; all?: string };

export default async function Inbox({ searchParams }: { searchParams: Promise<SP> }) {
  const me = await currentUser(), sp = await searchParams;
  let list = await listQuestions(me, { colour: sp.colour, status: sp.status, channel: sp.channel, q: sp.q, open: !sp.all && !sp.status });
  if (sp.sla) list = list.filter((q) => q.sla.state === sp.sla);
  if (sp.unlinked) list = list.filter((q) => !q.accountId);
  const link = (patch: SP) => {
    const next = { ...sp, ...patch };
    const qs = Object.entries(next).filter(([, v]) => v).map(([k, v]) => `${k}=${encodeURIComponent(v as string)}`).join("&");
    return `/inbox${qs ? `?${qs}` : ""}`;
  };
  return (
    <>
      <Head title="Inbox" sub="Every channel in one list. Safety and fraud questions are never here: they have their own, restricted list." />
      <form className="row" action="/inbox" style={{ marginBottom: 12 }}>
        <input type="search" name="q" defaultValue={sp.q ?? ""} placeholder="Search subject, text or #number" aria-label="Search" disabled={!can(me.role, "pii")} style={{ flex: "1 1 260px", maxWidth: 420 }} />
        <select name="channel" defaultValue={sp.channel ?? ""} aria-label="Channel">
          <option value="">All channels</option>
          {Object.entries(CHANNELS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
        <select name="status" defaultValue={sp.status ?? ""} aria-label="Status">
          <option value="">Open questions</option>
          {Object.entries(STATUS_LABEL).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
        <button className="btn" type="submit">Filter</button>
        {!can(me.role, "pii") && <span className="small muted">Search is off for this role: it does not see what customers wrote.</span>}
      </form>
      <div className="tabs">
        <Link href={link({ colour: undefined, sla: undefined })} className={!sp.colour && !sp.sla ? "on" : ""}>All</Link>
        {COLOURS.map((c) => <Link key={c} href={link({ colour: c, sla: undefined })} className={sp.colour === c ? "on" : ""}>{c[0].toUpperCase() + c.slice(1)}</Link>)}
        <Link href={link({ sla: "late", colour: undefined })} className={sp.sla === "late" ? "on" : ""}>Late</Link>
        <Link href={link({ sla: "risk", colour: undefined })} className={sp.sla === "risk" ? "on" : ""}>About to be late</Link>
      </div>
      <QuestionRows questions={list} empty="No question matches." />
    </>
  );
}
