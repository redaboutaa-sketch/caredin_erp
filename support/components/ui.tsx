import Link from "next/link";
import { formatMinutes } from "@/lib/domain/clock";
import { STATUS_LABEL, type Colour, type SlaState } from "@/lib/domain/light";
import { CHANNELS, type QuestionView } from "@/lib/services/questions";

export function Light({ colour }: { colour: Colour }) {
  return <span className={`pill ${colour}`}><i />{colour[0].toUpperCase() + colour.slice(1)}</span>;
}

export function Sla({ s }: { s: { state: SlaState; left: number; used: number; target: number } }) {
  const text = s.state === "done" ? "Solved" : s.state === "paused" ? "Clock stopped" : s.state === "late" ? `${formatMinutes(-s.left)} late` : `${formatMinutes(s.left)} left`;
  return <span className={`sla ${s.state}`}>{text}</span>;
}

export function Flash({ ok, error }: { ok?: string; error?: string }) {
  if (error) return <div className="flash err" role="alert">{error}</div>;
  if (ok) return <div className="flash ok" role="status">{ok}</div>;
  return null;
}

export function Head({ title, sub, children }: { title: string; sub?: string; children?: React.ReactNode }) {
  return (
    <div className="head">
      <div><h1>{title}</h1>{sub && <p className="sub">{sub}</p>}</div>
      {children && <div className="row">{children}</div>}
    </div>
  );
}

export function QuestionRows({ questions, empty = "Nothing here." }: { questions: QuestionView[]; empty?: string }) {
  if (!questions.length) return <div className="qlist"><div className="empty">{empty}</div></div>;
  return (
    <div className="qlist">
      {questions.map((q) => (
        <Link key={q.id} href={`/q/${q.id}`} className={`qrow ${q.colour} ${q.sla.state === "late" ? "late" : ""}`}>
          <div>
            <div className="q1"><span className="mono">#{q.id}</span> {q.subject}</div>
            <div className="q2">{q.who.name} · {q.who.sub} · {CHANNELS[q.channel] ?? q.channel} · {STATUS_LABEL[q.status]}{q.shiftId ? ` · ${q.shiftId}` : ""}</div>
            {q.preview && <div className="q3">{q.preview}</div>}
          </div>
          <div className="qs"><Light colour={q.colour} /><Sla s={q.sla} /></div>
        </Link>
      ))}
    </div>
  );
}

export const ago = (now: number, at: number) => {
  const m = (now - at) / 60_000;
  return m >= 0 ? `${formatMinutes(m)} ago` : `in ${formatMinutes(-m)}`;
};
