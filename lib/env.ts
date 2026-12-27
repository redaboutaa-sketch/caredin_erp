// Demo and production are two separate installations, each with its own
// database. APP_MODE says which one this is, and everything that differs
// follows from it: sign-in, demo data, the reset button, the demo screens.
// No database or network access here: the middleware imports this file too.

export type AppMode = "demo" | "production";

import { isTestAddress } from "./integrations/caredin/config";

type Env = Record<string, string | undefined>;

/** "production" by default on a production build, "demo" otherwise (local development, tests). */
export function appMode(env: Env = process.env): AppMode {
  const mode = env.APP_MODE ?? (env.NODE_ENV === "production" ? "production" : "demo");
  if (mode !== "demo" && mode !== "production") throw new Error(`APP_MODE must be "demo" or "production", not "${mode}"`);
  return mode;
}

export const isDemo = (env: Env = process.env) => appMode(env) === "demo";


const DEMO_ONLY = ["DEMO_USER", "DEMO_PASSWORD", "DEMO_RESET", "ERP_TODAY"];
const PRODUCTION_REQUIRED = ["SUPABASE_URL", "SUPABASE_ANON_KEY", "APP_URL"];

/** What is wrong with the configuration for this mode; empty when it is sound. */
export function environmentProblems(env: Env = process.env): string[] {
  const problems: string[] = [];
  let mode: AppMode;
  try {
    mode = appMode(env);
  } catch (e) {
    return [(e as Error).message];
  }
  if (mode === "production") {
    for (const k of DEMO_ONLY) if (env[k]) problems.push(`${k} is a demo setting and must not be set in production`);
    for (const k of PRODUCTION_REQUIRED) if (!env[k]) problems.push(`${k} must be set in production`);
    const db = env.DATABASE_URL;
    // A missing DATABASE_URL is refused by the database layer itself on a production build.
    if (db && !isTestAddress(db.replace(/^postgres(ql)?:/, "http:")) && !env.DATABASE_CA_CERT && !/[?&]sslmode=(require|verify-ca|verify-full)\b/.test(db)) {
      problems.push("The database connection must be encrypted in production: set DATABASE_CA_CERT, or sslmode=require in DATABASE_URL");
    }
    if (env.APP_URL && !/^https:\/\//.test(env.APP_URL) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(env.APP_URL)) {
      problems.push("APP_URL must be an https address in production");
    }
  }
  // The platform holds real personal data: a demo may only call a local or made-up address.
  const api = env.CAREDIN_API_URL;
  if (api) {
    if (!env.CAREDIN_API_KEY) problems.push("CAREDIN_API_KEY must be set when CAREDIN_API_URL is");
    if (mode === "demo" && !isTestAddress(api)) problems.push("A demo installation must not call a real platform: CAREDIN_API_URL may only be a local or .test/.example address");
    if (mode === "production" && !/^https:\/\//.test(api) && !isTestAddress(api)) problems.push("CAREDIN_API_URL must be an https address in production");
  }
  return problems;
}

/** Refuses to run on a configuration that mixes demo and production. */
export function assertEnvironment(env: Env = process.env): void {
  const problems = environmentProblems(env);
  if (problems.length) throw new Error(`Configuration refused (${appMode(env)}):\n- ${problems.join("\n- ")}`);
}

/**
 * Reading PDF invoices sends the document to an AI service outside this
 * installation. In production that is a decision, not a default: it needs
 * PDF_AI_ENABLED=1 on top of the API key.
 */
export function pdfReadingEnabled(env: Env = process.env): boolean {
  if (!env.ANTHROPIC_API_KEY) return false;
  return appMode(env) === "demo" || env.PDF_AI_ENABLED === "1";
}
