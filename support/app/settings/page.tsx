import { formatMinutes, holidays } from "@/lib/domain/clock";
import { COLOURS } from "@/lib/domain/light";
import { ROLE_LABEL, can, type Permission, type Role } from "@/lib/domain/permissions";
import { now, rules, topics } from "@/lib/services/core";
import { Head, Light } from "@/components/ui";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const PERMS: [Permission, string][] = [
  ["reply", "Send a reply"], ["note", "Internal note, status"], ["close", "Close a question"], ["colour", "Change the colour"], ["buttons", "Buttons towards the platform"],
  ["block:request", "Ask for an account block"], ["block:approve", "Decide on an account block"], ["safety", "Safety and fraud list"], ["pii", "See names and what customers wrote"], ["audit:read", "Read the log"],
];

export default async function Settings() {
  const r = await rules(), tp = await topics(), year = new Date(await now()).getUTCFullYear();
  return (
    <>
      <Head title="Rules" sub="The rules the desk runs on. Read-only in this demonstration; in a real installation the support lead changes them, and every change is recorded." />
      <div className="grid g2">
        <div className="card"><h3>Hours (Dutch time)</h3><dl className="kv">
          <dt>Opening hours</dt><dd>{r.open.days.map((d) => DAYS[d]).join(", ")} · {r.open.from} to {r.open.to} · closed on public holidays</dd>
          <dt>Urgent line</dt><dd>{r.urgent.days.length === 7 ? "Every day" : r.urgent.days.map((d) => DAYS[d]).join(", ")} · {r.urgent.from} to {r.urgent.to}</dd>
          <dt>Holidays {year}</dt><dd>{[...holidays(year)].sort().join(", ")}</dd>
        </dl><p className="small muted" style={{ marginTop: 8 }}>Good Friday and Liberation Day are not counted as closed days. That is a choice to confirm.</p></div>
        <div className="card"><h3>Reply deadlines</h3><dl className="kv">
          {COLOURS.map((c) => <span key={c} style={{ display: "contents" }}><dt><Light colour={c} /></dt><dd>{formatMinutes(r.sla[c])} · {c === "red" ? "urgent line hours" : c === "grey" ? "calendar time" : "opening hours"}</dd></span>)}
          <dt>About to be late</dt><dd>From {r.riskAt}% of the deadline</dd>
          <dt>Red by itself</dt><dd>Shift within {r.shiftHours} hours · phone option 9 · safety or fraud</dd>
          <dt>Phone alert</dt><dd>Every red question during the urgent line; outside it, only for a shift within {r.afterHoursAlert} hours</dd>
        </dl></div>
      </div>
      <h2>Topics</h2>
      <div className="tbl"><table><thead><tr><th>Topic</th><th>Colour</th><th>AI draft</th><th>List</th></tr></thead><tbody>
        {tp.map((t) => <tr key={t.name}><td>{t.name}</td><td><Light colour={t.colour} /></td><td>{t.noAi ? "Never" : "Allowed later, draft only"}</td><td>{t.restricted ? <span className="tag red">Restricted</span> : "Inbox"}</td></tr>)}
      </tbody></table></div>
      <h2>Roles</h2>
      <div className="tbl"><table><thead><tr><th>May</th>{(Object.keys(ROLE_LABEL) as Role[]).map((role) => <th key={role}>{ROLE_LABEL[role]}</th>)}</tr></thead><tbody>
        {PERMS.map(([p, label]) => <tr key={p}><td>{label}</td>{(Object.keys(ROLE_LABEL) as Role[]).map((role) => <td key={role}>{can(role, p) ? "Yes" : <span className="muted">No</span>}</td>)}</tr>)}
      </tbody></table></div>
    </>
  );
}
