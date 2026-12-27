import Link from "next/link";
import { currentUser } from "@/lib/session";
import { accountList } from "@/lib/services/context";
import { Head } from "@/components/ui";

export default async function Customers() {
  const list = await accountList(await currentUser());
  return (
    <>
      <Head title="Customers" sub="Read from the platform when this page opens. The support desk keeps no copy of persons or institutions." />
      <div className="tbl"><table>
        <thead><tr><th>Name</th><th>Type</th><th>Role or sector</th><th>Region</th><th>State</th></tr></thead>
        <tbody>
          {list.map((a) => (
            <tr key={a.id}>
              <td><Link href={`/customers/${a.id}`}>{a.name}</Link></td>
              <td>{a.type === "freelancer" ? "Freelancer" : "Institution"}</td>
              <td>{a.type === "freelancer" ? a.role : a.sector}</td><td>{a.region}</td>
              <td>{a.type === "freelancer" ? (a.signup.done ? "Active" : <span className="tag orange">Sign-up stuck at {a.signup.step}</span>) : `${a.contacts.length} contact(s)`}</td>
            </tr>
          ))}
        </tbody>
      </table></div>
    </>
  );
}
