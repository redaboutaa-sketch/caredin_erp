import { NextRequest, NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { authMode, supabaseConfig } from "@/lib/auth/mode";

const PUBLIC = ["/login", "/auth/"];

// Personal login: keeps the session fresh and sends anyone who is not signed in
// to the login page. Pages and services check the role again; this is the first gate.
async function personalLogin(req: NextRequest): Promise<NextResponse> {
  let res = NextResponse.next({ request: req });
  const { url, anonKey } = supabaseConfig();
  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll: (list) => {
        for (const { name, value } of list) req.cookies.set(name, value);
        res = NextResponse.next({ request: req });
        for (const { name, value, options } of list) res.cookies.set(name, value, options);
      },
    },
  });
  const { data } = await supabase.auth.getUser();
  const path = req.nextUrl.pathname;
  if (!data.user && !PUBLIC.some((p) => path === p || path.startsWith(p))) {
    // Behind a reverse proxy the request URL can carry an internal host name: APP_URL is the public address.
    return NextResponse.redirect(new URL("/login", process.env.APP_URL ?? req.nextUrl.origin));
  }
  return res;
}

// Demo: no accounts. When DEMO_USER and DEMO_PASSWORD are set (as on the demo
// server), every page asks for that shared login through HTTP Basic auth.
function demoLogin(req: NextRequest): NextResponse {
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

export function middleware(req: NextRequest) {
  return authMode() === "supabase" ? personalLogin(req) : demoLogin(req);
}

// The health check stays open: the proxy and the monitoring call it without a session.
export const config = { matcher: "/((?!_next/static|favicon.ico|api/health).*)" };
