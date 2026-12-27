import Link from "next/link";
import { formatLocal } from "@/lib/domain/clock";
import { can } from "@/lib/domain/permissions";
import { currentUser } from "@/lib/session";
import { caseList } from "@/lib/services/context";
import { Head } from "@/components/ui";

export default async function Cases() {
  const me = await currentUser(), list = await caseList(), pii = can(me.role, "pii");
  return (
    <>
      <Head title="Cases" sub="No-shows and disagreements about hours. They live in the platform, where the decision is kept on file. Support can open a case from a question and read it here; it does not decide here." />
      {list.map((c) => (
        <div className="card" key={c.id}>
          <div className="row" style={{ justifyContent: "space-between" }}>
            <h2 style={{ margin: 0 }}>{c.id} · {c.type} · <Link href={`/shifts/${c.shiftId}`}>{c.shiftId}</Link></h2>
            {c.decision ? <span className="tag green">Decided</span> : <span className="tag orange">Open</span>}
          </div>
          <p className="small muted">Opened {formatLocal(c.openedAt)}{c.automatic ? " · automatically, from a signal" : ""}</p>
          <p>{c.observed}</p>
          <div className="grid g2">
            <div><h3>Freelancer says</h3><p className="small">{pii ? c.freelancerSays ?? "No response yet." : "Hidden for this role."}</p></div>
            <div><h3>Institution says</h3><p className="small">{pii ? c.institutionSays ?? "No response yet." : "Hidden for this role."}</p></div>
          </div>
          <h3 style={{ marginTop: 10 }}>Evidence with time stamps</h3>
          <div className="timeline">{c.evidence.map((e, i) => <div key={i}><span className="mono">{formatLocal(e.at)}</span> · {e.text}</div>)}</div>
          {c.decision && <p style={{ marginTop: 10 }}><strong>Decision ({formatLocal(c.decision.at)}):</strong> {c.decision.outcome}</p>}
        </div>
      ))}
    </>
  );
}
