import Link from "next/link";
import { notFound } from "next/navigation";
import { formatLocal } from "@/lib/domain/clock";
import { currentUser } from "@/lib/session";
import { shiftCard } from "@/lib/services/context";
import { NotFound } from "@/lib/services/core";
import { listQuestions } from "@/lib/services/questions";
import { Head, QuestionRows } from "@/components/ui";

export default async function ShiftPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await currentUser(), id = (await params).id;
  const { shift: s, institution, freelancer } = await shiftCard(me, id).catch((e) => { if (e instanceof NotFound) notFound(); throw e; });
  const questions = (await listQuestions(me)).filter((q) => q.shiftId === id);
  return (
    <>
      <Head title={`${s.id} · ${s.kind}`} sub={`${s.place} · ${s.address}`} />
      <div className="grid g2">
        <div>
          <div className="card"><h3>Both sides</h3><dl className="kv">
            <dt>Institution</dt><dd><Link href={`/customers/${s.institutionId}`}>{institution}</Link></dd>
            <dt>Freelancer</dt><dd>{s.freelancerId ? <Link href={`/customers/${s.freelancerId}`}>{freelancer}</Link> : "Nobody"}</dd>
            <dt>On site</dt><dd>{s.onsite.name} · {s.onsite.phone}</dd>
            <dt>Start</dt><dd>{formatLocal(s.start)}</dd><dt>End</dt><dd>{formatLocal(s.end)}</dd><dt>State</dt><dd>{s.status}</dd>
            {s.cancel && <><dt>Cancelled</dt><dd>{s.cancel}</dd></>}
            {s.replacement && <><dt>Replacement</dt><dd>{s.replacement}</dd></>}
            {s.hours && <><dt>Hours</dt><dd>{s.hours}</dd></>}
          </dl>
            <p className="locked" style={{ marginTop: 10 }}>A replacement is requested by the institution, and freelancers respond themselves. Support cannot place anyone on a shift.</p>
          </div>
          <div className="card"><h3>What happened</h3><div className="timeline">{s.events.map((e, i) => <div key={i}><span className="mono">{formatLocal(e.at)}</span> · {e.text}</div>)}</div></div>
        </div>
        <div><h3>Questions about this shift</h3><QuestionRows questions={questions} empty="No questions about this shift." /></div>
      </div>
    </>
  );
}
