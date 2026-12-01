import { NextRequest, NextResponse } from "next/server";

// The POC has no user accounts. When DEMO_USER and DEMO_PASSWORD are set (as on
// the demo server), every page asks for that login through HTTP Basic auth.
export function middleware(req: NextRequest) {
  const user = process.env.DEMO_USER;
  const password = process.env.DEMO_PASSWORD;
  if (!user || !password) return NextResponse.next();
  const header = req.headers.get("authorization") ?? "";
  if (header.startsWith("Basic ")) {
    const [u, ...rest] = atob(header.slice(6)).split(":");
    if (u === user && rest.join(":") === password) return NextResponse.next();
  }
  return new NextResponse("Login required", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="CaredIn Finance Hub demo", charset="UTF-8"' },
  });
}

export const config = { matcher: "/((?!_next/static|favicon.ico).*)" };
