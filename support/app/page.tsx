import Link from "next/link";
import { COLOURS } from "@/lib/domain/light";
import { formatLocal } from "@/lib/domain/clock";
import { currentUser } from "@/lib/session";
import { now } from "@/lib/services/core";
import { alerts, listQuestions, signals } from "@/lib/services/questions";
import { ago, Flash, Head, QuestionRows } from "@/components/ui";

const HINT = { red: "Reply within 30 minutes", orange: "Within 2 working hours", green: "Within 4 working hours", grey: "Within a week" };

export default async function Today({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const me = await currentUser(), sp = await searchParams, t = await now();
  const open = await listQuestions(me, { open: true });
  const late = open.filter((q) => q.sla.state === "late").length, risk = open.filter((q) => q.sla.state === "risk").length;
  const queues: [string, string, number][] = [
    ["Late", "/inbox?sla=late", late], ["About to be late", "/inbox?sla=risk", risk],
    ["New, nobody replied yet", "/inbox?status=new", open.filter((q) => q.status === "new").length],
    ["Waiting on the customer", "/inbox?status=wait_customer", open.filter((q) => q.status === "wait_customer").length],
    ["Waiting on IT", "/inbox?status=wait_it", open.filter((q) => q.status === "wait_it").length],
    ["Sender not linked to an account", "/inbox?unlinked=1", open.filter((q) => !q.accountId).length],
  ];
  return (
    <>
      <Head title="Today" sub="Red first. A question that is late or about to be late moves up." />
      <Flash ok={sp.ok} error={sp.error} />
      <div className="tiles">
        {COLOURS.map((c) => {
          const n = open.filter((q) => q.colour === c);
          return (
            <Link key={c} href={`/inbox?colour=${c}`} className={`tile ${c} ${c === "red" && n.length ? "alert" : ""}`}>
              <div className="l">{c[0].toUpperCase() + c.slice(1)}</div><div className="v">{n.length}</div>
              <div className="d">{n.filter((q) => q.sla.state === "late").length ? `${n.filter((q) => q.sla.state === "late").length} late` : HINT[c]}</div>
            </Link>
          );
        })}
      </div>
      <div className="grid g2">
        <div>
          <h3>First five</h3>
          <QuestionRows questions={open.slice(0, 5)} empty="No open questions." />
          <p className="small" style={{ marginTop: 8 }}><Link href="/inbox">Open the inbox</Link></p>
        </div>
        <div>
          <h3>Work queues</h3>
          <div className="tbl"><table><tbody>
            {queues.map(([label, href, n]) => <tr key={label}><td><Link href={href}>{label}</Link></td><td className="mono" style={{ textAlign: "right" }}>{n}</td></tr>)}
          </tbody></table></div>
          <h3 style={{ marginTop: 18 }}>Phone alerts to the support lead</h3>
          <div className="card">
            {(await alerts(5)).map((a) => (
              <p key={`${a.question_id}${a.at}`} className="small"><Link href={`/q/${a.question_id}`}>#{a.question_id}</Link> · {a.sent ? <span className="tag red">Sent</span> : <span className="tag">Held</span>} · {a.why} · {ago(t, a.at)}</p>
            ))}
            <p className="small muted">One alert per red question. In the demo nothing reaches a phone. Who is on call, and the hand-over when nobody acknowledges, are open decisions.</p>
          </div>
          <h3 style={{ marginTop: 18 }}>Latest signals from the platform</h3>
          <div className="card">
            {(await signals(5)).map((s, i) => <p key={i} className="small"><span className="mono">{s.type}</span> · {s.entity_id} · {s.detail} · {formatLocal(s.at)}</p>)}
          </div>
        </div>
      </div>
    </>
  );
}
