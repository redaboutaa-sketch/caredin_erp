import Link from "next/link";
import { auditTrail } from "@/lib/services/audit";
import { Head } from "@/components/ui";

export default async function Audit() {
  const rows = await auditTrail(undefined, undefined, 300);
  const href = (e: string, id: string | null) => (e === "ap_invoice" && id ? `/invoices/${id}` : e === "vendor" ? "/vendors" : e === "bank_transaction" ? "/bank" : e === "payment_run" ? "/payments" : null);
  return (
    <>
      <Head title="Audit trail" sub="Who did what and when, including what the system did on its own (controls, touchless approvals, automatic matches). Entries are never edited." />
      <div className="tbl">
        <table>
          <thead><tr><th>When</th><th>Who</th><th>Action</th><th>Object</th><th>Detail</th></tr></thead>
          <tbody>
            {rows.map((r) => {
              const link = href(r.entity, r.entity_id);
              return (
                <tr key={r.id}>
                  <td className="mono">{r.at.slice(0, 16).replace("T", " ")}</td>
                  <td>{r.actor_name ?? <span className="muted">System</span>}</td>
                  <td>{r.action.replace(/_/g, " ").toLowerCase()}</td>
                  <td>{link ? <Link href={link}>{r.entity.replace("_", " ")}</Link> : r.entity.replace("_", " ")}</td>
                  <td className="muted mono" style={{ fontSize: 12, maxWidth: 420, overflowWrap: "anywhere" }}>{r.detail}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
