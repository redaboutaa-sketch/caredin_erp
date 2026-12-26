import { all, get, today } from "../db";
import { addDays, daysBetween, pct } from "../domain/money";

export async function dashboard() {
  const t = today();
  const sum = async (sql: string, ...p: (string | number)[]) => (await get<{ v: number }>(sql, ...p))?.v ?? 0;

  const openAp = await sum("SELECT COALESCE(SUM(gross_cents),0) AS v FROM ap_invoices WHERE status IN ('PENDING_APPROVAL','APPROVED','SCHEDULED','EXCEPTION')");
  const overdueAp = await sum("SELECT COALESCE(SUM(gross_cents),0) AS v FROM ap_invoices WHERE status IN ('PENDING_APPROVAL','APPROVED','EXCEPTION') AND due_date < ?", t);
  const dueSoon = await sum("SELECT COALESCE(SUM(gross_cents),0) AS v FROM ap_invoices WHERE status = 'APPROVED' AND due_date BETWEEN ? AND ?", t, addDays(t, 7));
  const counts = Object.fromEntries((await all<{ status: string; n: number }>("SELECT status, COUNT(*) AS n FROM ap_invoices GROUP BY status")).map((r) => [r.status, r.n]));

  const processed = await all<{ id: string; received_at: string; approved_at: string }>(
    "SELECT id, received_at, approved_at FROM ap_invoices WHERE approved_at IS NOT NULL",
  );
  const touchless = (await get<{ n: number }>("SELECT COUNT(DISTINCT entity_id) AS n FROM audit_log WHERE action = 'AUTO_APPROVED'"))?.n ?? 0;
  const cycle = processed.length
    ? Math.round((processed.reduce((s, r) => s + Math.max(0, daysBetween(r.received_at, r.approved_at)), 0) / processed.length) * 10) / 10
    : 0;
  const paidOnTime = await all<{ due_date: string; paid_at: string }>("SELECT due_date, paid_at FROM ap_invoices WHERE paid_at IS NOT NULL");

  const openAr = await sum("SELECT COALESCE(SUM(gross_cents),0) AS v FROM ar_invoices WHERE paid_at IS NULL");
  const overdueAr = await sum("SELECT COALESCE(SUM(gross_cents),0) AS v FROM ar_invoices WHERE paid_at IS NULL AND due_date < ?", t);
  const paidAr = await all<{ invoice_date: string; paid_at: string }>("SELECT invoice_date, paid_at FROM ar_invoices WHERE paid_at IS NOT NULL");
  const dso = paidAr.length ? Math.round(paidAr.reduce((s, r) => s + daysBetween(r.invoice_date, r.paid_at), 0) / paidAr.length) : 0;

  const bank = (await get<{ total: number; auto: number; manual: number; open: number }>(
    `SELECT COUNT(*) AS total,
       (SELECT COUNT(DISTINCT entity_id) FROM audit_log WHERE action = 'AUTO_RECONCILED') AS auto,
       (SELECT COUNT(DISTINCT entity_id) FROM audit_log WHERE action = 'RECONCILED') AS manual,
       SUM(CASE WHEN status IN ('UNMATCHED','SUGGESTED') THEN 1 ELSE 0 END) AS open
     FROM bank_transactions`,
  ))!;

  const apOpenRows = await all<{ due_date: string; gross_cents: number }>("SELECT due_date, gross_cents FROM ap_invoices WHERE status IN ('PENDING_APPROVAL','APPROVED','SCHEDULED','EXCEPTION')");
  const arOpenRows = await all<{ due_date: string; gross_cents: number }>("SELECT due_date, gross_cents FROM ar_invoices WHERE paid_at IS NULL");
  const aging = [
    { label: "Not due", from: -10_000, to: 0 },
    { label: "1-30 days", from: 1, to: 30 },
    { label: "31-60 days", from: 31, to: 60 },
    { label: "60+ days", from: 61, to: 10_000 },
  ].map((b) => ({
    label: b.label,
    ap: apOpenRows
      .filter((r) => { const late = daysBetween(r.due_date, t); return late >= b.from && late <= b.to; }).reduce((s, r) => s + r.gross_cents, 0),
    ar: arOpenRows
      .filter((r) => { const late = daysBetween(r.due_date, t); return late >= b.from && late <= b.to; }).reduce((s, r) => s + r.gross_cents, 0),
  }));

  const spendByCostCenter = await all<{ code: string; name: string; budget: number; spend: number }>(
    `SELECT c.code, c.name, c.annual_budget_cents AS budget, COALESCE(SUM(l.debit_cents - l.credit_cents), 0) AS spend
     FROM cost_centers c LEFT JOIN journal_lines l ON l.cost_center = c.code AND l.account LIKE '4%'
     GROUP BY c.code ORDER BY c.code`,
  );

  return {
    openAp, overdueAp, dueSoon, counts,
    touchlessRate: pct(touchless, processed.length),
    cycleDays: cycle,
    onTimeRate: pct(paidOnTime.filter((r) => r.paid_at <= r.due_date).length, paidOnTime.length),
    openAr, overdueAr, dso,
    bankAutoRate: pct(bank.auto, bank.total),
    bankOpen: bank.open ?? 0,
    aging, spendByCostCenter,
    exceptions: counts.EXCEPTION ?? 0,
    pendingApproval: counts.PENDING_APPROVAL ?? 0,
  };
}
