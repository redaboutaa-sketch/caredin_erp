import { isDemo } from "@/lib/env";
import { currentUser } from "@/lib/session";
import fs from "node:fs";
import path from "node:path";

export async function GET(_req: Request, { params }: { params: Promise<{ file: string }> }) {
  await currentUser();
  if (!isDemo()) return new Response("Not found", { status: 404 });
  const name = path.basename((await params).file);
  const file = path.join(process.cwd(), "samples", name);
  if (!fs.existsSync(file)) return new Response("Not found", { status: 404 });
  const type = name.endsWith(".csv") ? "text/csv; charset=utf-8" : "application/xml; charset=utf-8";
  return new Response(fs.readFileSync(file), { headers: { "Content-Type": type, "Content-Disposition": `attachment; filename="${name}"` } });
}
