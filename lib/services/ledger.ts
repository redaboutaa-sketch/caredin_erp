import { all, get, run, newId, nowIso } from "../db";
import { isBalanced, type PostingLine } from "../domain/posting";
import { vatReturn } from "../domain/vatReturn";

/** Books a journal entry once per business event (idempotent on source). */
export async function post(sourceType: string, sourceId: string, date: string, description: string, lines: PostingLine[]): Promise<void> {
  if (!isBalanced(lines)) throw new Error(`Unbalanced entry for ${sourceType} ${sourceId}`);
  if (await get("SELECT id FROM journal_entries WHERE source_type = ? AND source_id = ?", sourceType, sourceId)) return;
  const id = newId("je");
  await run("INSERT INTO journal_entries (id, entry_date, source_type, source_id, description, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    id, date, sourceType, sourceId, description, nowIso());
  for (const l of lines) {
    await run(
      `INSERT INTO journal_lines (id, entry_id, account, debit_cents, credit_cents, vat_code, vat_box, vat_base_cents, cost_center)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      newId("jl"), id, l.account, l.debitCents, l.creditCents, l.vatCode ?? null, l.vatBox ?? null, l.vatBaseCents ?? null, l.costCenter ?? null,
    );
  }
}

export async function journal(limit = 100) {
  const entries = await all<{ id: string; entry_date: string; source_type: string; source_id: string; description: string }>(
    "SELECT * FROM journal_entries ORDER BY entry_date DESC, created_at DESC LIMIT ?", limit,
  );
  return Promise.all(entries.map(async (e) => ({
    ...e,
    lines: await all<{ account: string; name: string; debit_cents: number; credit_cents: number; vat_box: string | null; cost_center: string | null }>(
      "SELECT l.*, a.name FROM journal_lines l JOIN gl_accounts a ON a.code = l.account WHERE l.entry_id = ? ORDER BY l.debit_cents DESC", e.id,
    ),
  })));
}

export async function trialBalance(from: string, to: string) {
  return await all<{ code: string; name: string; type: string; debit: number; credit: number }>(
    `SELECT a.code, a.name, a.type, COALESCE(SUM(l.debit_cents),0) AS debit, COALESCE(SUM(l.credit_cents),0) AS credit
     FROM gl_accounts a
     JOIN journal_lines l ON l.account = a.code
     JOIN journal_entries e ON e.id = l.entry_id AND e.entry_date BETWEEN ? AND ?
     GROUP BY a.code ORDER BY a.code`, from, to,
  );
}

export async function vatReturnFor(from: string, to: string) {
  const lines = await all<{ vat_box: string | null; vat_base_cents: number | null; debit_cents: number; credit_cents: number; account: string }>(
    `SELECT l.vat_box, l.vat_base_cents, l.debit_cents, l.credit_cents, l.account FROM journal_lines l
     JOIN journal_entries e ON e.id = l.entry_id WHERE l.vat_box IS NOT NULL AND e.entry_date BETWEEN ? AND ?`, from, to,
  );
  return vatReturn(lines.map((l) => ({ vatBox: l.vat_box, vatBaseCents: l.vat_base_cents, debitCents: l.debit_cents, creditCents: l.credit_cents, account: l.account })));
}
