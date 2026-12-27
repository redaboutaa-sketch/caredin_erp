import Link from "next/link";
import { currentUser } from "@/lib/session";
import { accountName, checkList } from "@/lib/services/context";
import { now } from "@/lib/services/core";
import { ago, Head } from "@/components/ui";

export default async function Checks() {
  const me = await currentUser(), t = await now(), list = await checkList();
  return (
    <>
      <Head title="Checks waiting" sub="KvK, BIG and photo reviews waiting in the platform's admin, oldest first. The review itself is done there; support sees the queue so it can tell a customer what is waiting, never when it will be done." />
      <div className="tbl"><table>
        <thead><tr><th>Check</th><th>Freelancer</th><th>Kind</th><th>Waiting</th></tr></thead>
        <tbody>{await Promise.all(list.map(async (c) => (
          <tr key={c.id}><td className="mono">{c.id}</td><td><Link href={`/customers/${c.accountId}`}>{await accountName(me, c.accountId)}</Link></td><td>{c.kind}</td><td>{ago(t, c.since)}</td></tr>
        )))}</tbody>
      </table></div>
    </>
  );
}
