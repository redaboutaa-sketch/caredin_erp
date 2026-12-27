import { formatLocal } from "@/lib/domain/clock";
import { can } from "@/lib/domain/permissions";
import { currentUser } from "@/lib/session";
import { auditTrail } from "@/lib/services/core";
import { Head } from "@/components/ui";

export default async function Log() {
  const me = await currentUser();
  if (!can(me.role, "audit:read")) return <><Head title="Log" /><p className="locked">The log is not available for this role.</p></>;
  const rows = await auditTrail(300);
  return (
    <>
      <Head title="Log" sub="Who looked at which card, used which button, changed what. Lines are only ever added." />
      <div className="tbl"><table>
        <thead><tr><th>When</th><th>Who</th><th>What</th><th>About</th><th>Detail</th></tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i}><td className="mono">{formatLocal(r.at)}</td><td>{r.actor_name ?? "System"}</td><td>{r.action}</td><td>{r.entity} {r.entity_id ?? ""}</td><td className="small">{r.detail ?? ""}</td></tr>)}
          {!rows.length && <tr><td colSpan={5} className="muted">Nothing recorded yet.</td></tr>}</tbody>
      </table></div>
    </>
  );
}
