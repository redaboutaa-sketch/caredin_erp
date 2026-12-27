import { can } from "@/lib/domain/permissions";
import { currentUser } from "@/lib/session";
import { accountList, shiftList } from "@/lib/services/context";
import { topics } from "@/lib/services/core";
import { CHANNELS, listQuestions } from "@/lib/services/questions";
import { moveClock, resetDemoData, simulateIncoming } from "@/app/actions";
import { Flash, Head } from "@/components/ui";

export default async function Demo({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const me = await currentUser(), sp = await searchParams;
  if (!can(me.role, "demo")) return <><Head title="Demo controls" /><p className="locked">Not available for this role.</p></>;
  const accounts = await accountList(me), shifts = await shiftList(), tp = await topics(), open = await listQuestions(me, { open: true });
  return (
    <>
      <Head title="Demo controls" sub="These stand in for the channels and for time passing. They exist only in the demonstration." />
      <Flash ok={sp.ok} error={sp.error} />
      <div className="grid g2">
        <form action={simulateIncoming} className="card stack">
          <h3>A message comes in</h3>
          <div className="form">
            <label>Channel<select name="channel">{Object.entries(CHANNELS).filter(([k]) => k !== "app").map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <label>From<select name="account"><option value="">Someone without an account</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
            <label>Name, if no account<input name="sender" placeholder="@handle or name" /></label>
            <label>Add to question<select name="question"><option value="">New question</option>{open.map((q) => <option key={q.id} value={q.id}>#{q.id} {q.subject.slice(0, 40)}</option>)}</select></label>
            <label>Topic<select name="topic"><option value="">Not known</option>{tp.map((t) => <option key={t.name}>{t.name}</option>)}</select></label>
            <label>About shift<select name="shift"><option value="">None</option>{shifts.map((s) => <option key={s.id} value={s.id}>{s.id} · {s.status}</option>)}</select></label>
          </div>
          <label>Subject<input name="subject" placeholder="Subject of a new question" /></label>
          <label>Text<textarea name="text" placeholder="Try: Here is my passport, my BSN is 111222333" style={{ minHeight: 70 }} /></label>
          <div className="form">
            <label>Attachment name<input name="attachment" placeholder="passport_scan.jpg" /></label>
            <label style={{ display: "flex", gap: 8, alignItems: "center" }}><input type="checkbox" name="menu9" value="1" style={{ minHeight: 0 }} />Caller chose phone option 9</label>
          </div>
          <div><button className="btn primary" type="submit">Receive the message</button></div>
        </form>
        <div>
          <div className="card stack">
            <h3>Move the demo clock</h3>
            <p className="small muted">Deadlines only run during opening hours (red: the urgent line). Moving the clock shows questions turning late, and the pause while waiting.</p>
            <div className="row">
              {[[15, "+15 min"], [60, "+1 hour"], [240, "+4 hours"], [1440, "+1 day"], [0, "Back to real time"]].map(([m, label]) => (
                <form key={label} action={moveClock}><input type="hidden" name="minutes" value={m} /><button className="btn" type="submit">{label}</button></form>
              ))}
            </div>
          </div>
          <form action={resetDemoData} className="card stack">
            <h3>Start again</h3>
            <p className="small muted">Puts every question, note and log line back to the starting point.</p>
            <div><button className="btn danger" type="submit">Reset the demonstration</button></div>
          </form>
        </div>
      </div>
    </>
  );
}
