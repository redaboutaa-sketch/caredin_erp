import { paidStatusExport } from "@/lib/services/ar";
import { ensureSeeded } from "@/lib/bootstrap";
import { today } from "@/lib/db";

export async function GET() {
  await ensureSeeded();
  return new Response(await paidStatusExport(), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="betaalstatus-servicefacturen-${today()}.csv"` },
  });
}
