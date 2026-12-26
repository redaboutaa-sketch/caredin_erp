import { paymentRunXml } from "@/lib/services/payments";
import { ensureSeeded } from "@/lib/bootstrap";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  await ensureSeeded();
  const run = await paymentRunXml((await params).id);
  if (!run) return new Response("Not found", { status: 404 });
  return new Response(run.xml, {
    headers: { "Content-Type": "application/xml; charset=utf-8", "Content-Disposition": `attachment; filename="${run.reference}.xml"` },
  });
}
