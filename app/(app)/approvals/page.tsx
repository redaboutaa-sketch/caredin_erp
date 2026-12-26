import Link from "next/link";
import { approvalQueue, listInvoices } from "@/lib/services/ap";
import { currentUser } from "@/lib/session";
import { Eur, Head, roleLabel } from "@/components/ui";

export default async function Approvals() {
  const me = await currentUser();
  const mine = await approvalQueue(me.id);
  const others = (await listInvoices("PENDING_APPROVAL")).filter((i) => !mine.some((m) => m.id === i.id));
  const steps = (json: string | null) => (JSON.parse(json ?? "[]") as string[]).map(roleLabel).join(" → ");
  return (
    <>
      <Head title="My approvals" sub={`Invoices waiting for ${me.name} (${roleLabel(me.role)}). Use the role switch at the bottom left to act as another person.`} />
      <div className="tbl">
        <table>
          <thead><tr><th>Supplier</th><th>Invoice</th><th>Approval chain</th><th>Due</th><th className="num">Amount</th></tr></thead>
          <tbody>
            {mine.length === 0 && <tr><td colSpan={5} className="muted">Nothing waits for you.</td></tr>}
            {mine.map((i) => (
              <tr key={i.id}>
                <td>{i.vendor_name}</td>
                <td><Link href={`/invoices/${i.id}`}>{i.invoice_number}</Link></td>
                <td className="muted">{steps(i.required_approvals_json)}</td>
                <td className="mono">{i.due_date}</td>
                <td className="num"><Eur cents={i.gross_cents} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h2>Waiting for someone else</h2>
      <div className="tbl">
        <table>
          <thead><tr><th>Supplier</th><th>Invoice</th><th>Approval chain</th><th className="num">Amount</th></tr></thead>
          <tbody>
            {others.length === 0 && <tr><td colSpan={4} className="muted">None.</td></tr>}
            {others.map((i) => (
              <tr key={i.id}>
                <td>{i.vendor_name}</td>
                <td><Link href={`/invoices/${i.id}`}>{i.invoice_number}</Link></td>
                <td className="muted">{steps(i.required_approvals_json)}</td>
                <td className="num"><Eur cents={i.gross_cents} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
