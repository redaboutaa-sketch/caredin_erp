import { isDemo } from "@/lib/env";
import { currentUser } from "@/lib/session";
import { today } from "@/lib/db";
import { demoMonthlyInvoice, monthlyInvoiceUbl } from "@/lib/demo/monthly";

export async function GET(req: Request) {
  await currentUser();
  if (!isDemo()) return new Response("Not found", { status: 404 });
  const variant = new URL(req.url).searchParams.get("variant") === "discrepancy" ? "discrepancy" : "clean";
  const inv = demoMonthlyInvoice(today(), variant);
  return new Response(monthlyInvoiceUbl(inv), {
    headers: { "Content-Type": "application/xml; charset=utf-8", "Content-Disposition": `attachment; filename="${inv.number}.xml"` },
  });
}
