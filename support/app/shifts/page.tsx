import Link from "next/link";
import { formatLocal } from "@/lib/domain/clock";
import { currentUser } from "@/lib/session";
import { accountName, shiftList } from "@/lib/services/context";
import { now } from "@/lib/services/core";
import { ago, Head } from "@/components/ui";

export default async function Shifts() {
  const me = await currentUser(), t = await now(), list = await shiftList();
  return (
    <>
      <Head title="Shifts" sub="Read from the platform. A question about a shift that starts within 24 hours is red." />
      <div className="tbl"><table>
        <thead><tr><th>Shift</th><th>Institution</th><th>Freelancer</th><th>Where</th><th>Start</th><th>State</th></tr></thead>
        <tbody>
          {await Promise.all(list.map(async (s) => (
            <tr key={s.id}>
              <td><Link href={`/shifts/${s.id}`}>{s.id}</Link><div className="small muted">{s.kind}</div></td>
              <td>{await accountName(me, s.institutionId)}</td><td>{s.freelancerId ? await accountName(me, s.freelancerId) : <span className="muted">Nobody</span>}</td>
              <td>{s.place}</td><td>{formatLocal(s.start)}<div className="small muted">{ago(t, s.start)}</div></td>
              <td>{["cancelled", "no_checkin"].includes(s.status) ? <span className="tag red">{s.status}</span> : s.status}</td>
            </tr>
          )))}
        </tbody>
      </table></div>
    </>
  );
}
