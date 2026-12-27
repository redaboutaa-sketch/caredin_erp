// Reference data every installation needs. The ledger postings (lib/domain/posting.ts)
// book on these account codes, so the chart of accounts is part of the system.

import { run } from "./db";

export const GL = [
  ["1100", "Bank ING", "ASSET"], ["1300", "Debiteuren", "ASSET"], ["1510", "Te vorderen btw (voorbelasting)", "ASSET"],
  ["1600", "Crediteuren", "LIABILITY"], ["1710", "Af te dragen btw", "LIABILITY"], ["1720", "Btw verlegd (verschuldigd)", "LIABILITY"],
  ["4000", "Hosting en infrastructuur", "EXPENSE"], ["4010", "Software-abonnementen", "EXPENSE"], ["4020", "AI- en API-diensten", "EXPENSE"],
  ["4100", "Marketing", "EXPENSE"], ["4200", "Inhuur ontwikkeling", "EXPENSE"], ["4300", "Juridisch en advies", "EXPENSE"],
  ["4400", "Bankkosten", "EXPENSE"], ["4500", "Telefonie en internet", "EXPENSE"], ["4600", "Huisvesting", "EXPENSE"],
  ["4700", "Kantoorkosten", "EXPENSE"], ["8000", "Omzet platformfee", "REVENUE"], ["8010", "Omzet credits (app stores)", "REVENUE"],
] as const;

export const COST_CENTERS = [
  ["PLAT", "Platform & IT", 12_000_000],
  ["SALES", "Sales & Marketing", 6_000_000],
  ["OPS", "Operations & Support", 2_500_000],
  ["GA", "General & Administration", 4_000_000],
] as const;

export async function insertChartOfAccounts(): Promise<void> {
  for (const g of GL) await run("INSERT INTO gl_accounts (code, name, type) VALUES (?, ?, ?)", ...g);
}
