import { formatEur } from "@/lib/domain/money";

export function Eur({ cents }: { cents: number }) {
  return <span className="num">{formatEur(cents)}</span>;
}

const STATUS: Record<string, [string, string]> = {
  RECEIVED: ["Received", "info"],
  EXCEPTION: ["Exception", "crit"],
  PENDING_APPROVAL: ["Awaiting approval", "warn"],
  APPROVED: ["Approved", "accent"],
  SCHEDULED: ["In payment run", "info"],
  PAID: ["Paid", "ok"],
  REJECTED: ["Rejected", ""],
  DUPLICATE: ["Duplicate", ""],
  MATCHED: ["Matched", "ok"],
  SUGGESTED: ["To confirm", "warn"],
  UNMATCHED: ["Unmatched", "crit"],
  IGNORED: ["Ignored", ""],
  EXPORTED: ["File ready", "warn"],
  RECONCILED: ["Paid & reconciled", "ok"],
  PASS: ["Pass", "ok"],
  WARN: ["Check", "warn"],
  FAIL: ["Fail", "crit"],
  NOT_DUE: ["Not due", ""],
  OVERDUE: ["Overdue", "warn"],
  REMINDED: ["Reminder sent", "warn"],
  NOTICE_SENT: ["Notice sent", "crit"],
  FINAL_NOTICE_SENT: ["14-day letter sent", "crit"],
  COLLECTION: ["Decide on collection", "crit"],
  OPEN: ["Open", "accent"],
  CLOSED: ["Closed", ""],
};

export function Status({ value }: { value: string }) {
  const [label, tone] = STATUS[value] ?? [value, ""];
  return <span className={`pill ${tone}`}>{label}</span>;
}

export function Flash({ ok, error }: { ok?: string; error?: string }) {
  if (error) return <div className="flash err" role="alert">{error}</div>;
  if (ok) return <div className="flash ok" role="status">{ok}</div>;
  return null;
}

export function Head({ title, sub, children }: { title: string; sub?: string; children?: React.ReactNode }) {
  return (
    <div className="head">
      <div>
        <h1>{title}</h1>
        {sub && <p className="sub">{sub}</p>}
      </div>
      {children && <div className="row">{children}</div>}
    </div>
  );
}

export const roleLabel = (r: string) =>
  ({ AP_CLERK: "AP clerk", BUDGET_OWNER: "Budget owner", FINANCE_MANAGER: "Finance manager", OWNER: "Owner" })[r] ?? r;

export const method = (m: string) => ({ TRANSFER: "Bank transfer", DIRECT_DEBIT: "Direct debit", CARD: "Card" })[m] ?? m;
