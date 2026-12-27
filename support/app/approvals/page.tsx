import Link from "next/link";
import { formatLocal } from "@/lib/domain/clock";
import { can } from "@/lib/domain/permissions";
import { currentUser } from "@/lib/session";
import { blockRequests } from "@/lib/services/actions";
import { accountName } from "@/lib/services/context";
import { decideBlockRequest } from "@/app/actions";
import { Flash, Head } from "@/components/ui";

export default async function Approvals({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const me = await currentUser(), sp = await searchParams, list = await blockRequests();
  return (
    <>
      <Head title="Block requests" sub="Blocking an account takes two people: support asks, IT decides. The person who asked cannot decide." />
      <Flash ok={sp.ok} error={sp.error} />
      <div className="tbl"><table>
        <thead><tr><th>Account</th><th>Reason</th><th>Asked by</th><th>Question</th><th>Decision</th></tr></thead>
        <tbody>
          {await Promise.all(list.map(async (r) => (
            <tr key={r.id}>
              <td>{await accountName(me, r.account_id)}</td><td>{r.reason}</td><td>{r.requested_name}<div className="small muted">{formatLocal(r.requested_at)}</div></td>
              <td>{r.question_id ? <Link href={`/q/${r.question_id}`}>#{r.question_id}</Link> : ""}</td>
              <td>{r.decision ? `${r.decision === "APPROVED" ? "Approved" : "Refused"} by ${r.decided_name}` : can(me.role, "block:approve") ? (
                <div className="row">
                  <form action={decideBlockRequest}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="decision" value="approve" /><button className="btn danger" type="submit">Approve block</button></form>
                  <form action={decideBlockRequest}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="decision" value="refuse" /><button className="btn" type="submit">Refuse</button></form>
                </div>
              ) : <span className="tag orange">Waiting for IT</span>}</td>
            </tr>
          )))}
          {!list.length && <tr><td colSpan={5} className="muted">No requests. A support lead can ask for a block from a question.</td></tr>}
        </tbody>
      </table></div>
    </>
  );
}
