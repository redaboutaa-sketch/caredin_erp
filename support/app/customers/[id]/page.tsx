import Link from "next/link";
import { notFound } from "next/navigation";
import { formatLocal } from "@/lib/domain/clock";
import { currentUser } from "@/lib/session";
import { accountCard } from "@/lib/services/context";
import { NotFound } from "@/lib/services/core";
import { listQuestions } from "@/lib/services/questions";
import { Head, QuestionRows } from "@/components/ui";

export default async function Customer({ params }: { params: Promise<{ id: string }> }) {
  const me = await currentUser(), id = (await params).id;
  const { account: a, shifts, invoices } = await accountCard(me, id).catch((e) => { if (e instanceof NotFound) notFound(); throw e; });
  const questions = (await listQuestions(me)).filter((q) => q.accountId === id);
  return (
    <>
      <Head title={a.name} sub={`${a.type === "freelancer" ? `Freelancer · ${a.role}` : `Institution · ${a.sector}`} · ${a.region} · read from the platform; opening this card is recorded`} />
      <div className="grid g2">
        <div>
          {a.type === "freelancer" ? (
            <>
              <div className="card"><h3>Contact</h3><dl className="kv">
                <dt>Phone</dt><dd>{a.phone}</dd><dt>E-mail</dt><dd>{a.email}</dd><dt>App</dt><dd>{a.app}</dd>
                <dt>WhatsApp consent</dt><dd>{a.whatsappConsent ? "Yes" : "No"}</dd><dt>Joined</dt><dd>{formatLocal(a.joinedAt).slice(0, 10)}</dd>
              </dl></div>
              <div className="card"><h3>Sign-up and checks</h3>
                <p>{a.signup.done ? "Sign-up complete." : `Stuck at step: ${a.signup.step}.`}</p>
                {a.signup.missing?.map((m) => <p key={m} className="small">· {m}</p>)}
                <dl className="kv" style={{ marginTop: 8 }}>
                  {Object.entries(a.checks).map(([k, c]) => <span key={k} style={{ display: "contents" }}><dt>{k.toUpperCase()}</dt><dd>{c.state}{c.note ? ` · ${c.note}` : ""}</dd></span>)}
                </dl>
                <p className="locked" style={{ marginTop: 10 }}>The state of each check only. Documents, their numbers and the independence indicator are not shown to support.</p>
              </div>
              <div className="card"><h3>Own invoices</h3>
                {invoices.length ? invoices.map((i) => <p key={i.shiftId} className="small">Shift {i.shiftId}: {i.state}</p>) : <p className="small muted">None.</p>}
                <p className="locked">Caredin does not see money move between an institution and a freelancer. &ldquo;Paid&rdquo; only ever means the institution said so.</p>
              </div>
            </>
          ) : (
            <>
              <div className="card"><h3>Contacts</h3>
                {a.contacts.map((c) => <p key={c.email} className="small"><strong>{c.name}</strong> · {c.role} · {c.phone} · {c.email}</p>)}
              </div>
              <div className="card"><h3>Caredin&apos;s platform fee invoices</h3>
                <div className="tbl"><table><thead><tr><th>Number</th><th>Period</th><th>Hours</th><th>Excl. VAT</th><th>State</th></tr></thead><tbody>
                  {a.feeInvoices.map((i) => <tr key={i.number}><td className="mono">{i.number}</td><td>{i.period}</td><td>{i.hours}</td><td>€ {i.amountExclVat}</td><td>{i.state === "Paid" ? <span className="tag green">Paid</span> : <span className="tag orange">Unpaid</span>}</td></tr>)}
                </tbody></table></div>
                <p className="small muted" style={{ marginTop: 8 }}>In the target set-up the payment state comes from the Finance Hub, read-only.</p>
              </div>
            </>
          )}
        </div>
        <div>
          <h3>Questions</h3>
          <QuestionRows questions={questions} empty="No questions from this customer." />
          <h3 style={{ marginTop: 18 }}>Shifts</h3>
          <div className="tbl"><table><tbody>
            {shifts.map((s) => <tr key={s.id}><td><Link href={`/shifts/${s.id}`}>{s.id}</Link></td><td>{s.kind}</td><td>{formatLocal(s.start)}</td><td>{s.status}</td></tr>)}
            {!shifts.length && <tr><td className="muted">No shifts.</td></tr>}
          </tbody></table></div>
        </div>
      </div>
    </>
  );
}
