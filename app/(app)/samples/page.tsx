import { notFound } from "next/navigation";
import { isDemo } from "@/lib/env";
import fs from "node:fs";
import path from "node:path";
import { Head } from "@/components/ui";

const DESCRIPTIONS: Record<string, string> = {
  "meijer-advies.xml": "UBL e-invoice from a known supplier that needs no PO: passes every control and goes straight to the budget owner.",
  "vandijk-overrun.xml": "UBL e-invoice that exceeds the remaining PO budget: lands in the exception queue.",
  "checkly-new-supplier.xml": "UBL e-invoice from a German supplier that is not in the master data yet.",
  "service-facturen.csv": "Platform export of new ServiceFactuur invoices (receivables import).",
  "zzp-facturen.csv": "Platform export of professionals' invoices (read-only monitor).",
};

export default async function Samples() {
  if (!isDemo()) notFound();
  const dir = path.join(process.cwd(), "samples");
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => !f.startsWith(".")) : [];
  return (
    <>
      <Head title="Sample files" sub="Files to try the upload and import screens with." />
      <div className="tbl">
        <table>
          <thead><tr><th>File</th><th>What it shows</th></tr></thead>
          <tbody>
            {files.map((f) => <tr key={f}><td><a href={`/samples/${f}`}>{f}</a></td><td className="muted">{DESCRIPTIONS[f] ?? ""}</td></tr>)}
          </tbody>
        </table>
      </div>
    </>
  );
}
