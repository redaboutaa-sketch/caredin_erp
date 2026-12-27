// For the reverse proxy and the monitoring: is the server up and can it reach
// its database? Open without sign-in, so it says nothing else.
import { get } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await get("SELECT 1 AS ok");
    return Response.json({ status: "ok" }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ status: "unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
