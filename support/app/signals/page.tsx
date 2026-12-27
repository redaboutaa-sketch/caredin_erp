import Link from "next/link";
import { formatLocal } from "@/lib/domain/clock";
import { signals } from "@/lib/services/questions";
import { Head } from "@/components/ui";

export default async function Signals() {
  const list = await signals(100);
  return (
    <>
      <Head title="Signals from the platform" sub="What the platform tells the support desk: identifiers and states only, never a name, a message or a document. Today the platform sends two kinds of signal; the others here are what the demo assumes it will send." />
      <div className="tbl"><table>
        <thead><tr><th>When</th><th>Signal</th><th>About</th><th>Detail</th><th>Question</th></tr></thead>
        <tbody>{list.map((s, i) => (
          <tr key={i}><td className="mono">{formatLocal(s.at)}</td><td className="mono">{s.type}</td><td>{s.entity_id}</td><td>{s.detail}</td><td>{s.question_id ? <Link href={`/q/${s.question_id}`}>#{s.question_id}</Link> : ""}</td></tr>
        ))}</tbody>
      </table></div>
    </>
  );
}
