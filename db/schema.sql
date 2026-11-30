-- CaredIn Finance Hub - schema (SQLite, Postgres-compatible types where possible).
-- All amounts are stored in euro cents (INTEGER) to avoid rounding errors.

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL CHECK (role IN ('AP_CLERK','BUDGET_OWNER','FINANCE_MANAGER','OWNER')),
  cost_center TEXT
);

CREATE TABLE IF NOT EXISTS gl_accounts (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('ASSET','LIABILITY','EQUITY','REVENUE','EXPENSE'))
);

CREATE TABLE IF NOT EXISTS cost_centers (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  owner_id TEXT REFERENCES users(id),
  annual_budget_cents INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS vendors (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  country TEXT NOT NULL,
  kvk TEXT,
  vat_number TEXT,
  iban TEXT,
  bic TEXT,
  iban_changed_at TEXT,
  iban_verified INTEGER NOT NULL DEFAULT 1,
  email TEXT,
  default_gl TEXT REFERENCES gl_accounts(code),
  default_cost_center TEXT REFERENCES cost_centers(code),
  payment_method TEXT NOT NULL DEFAULT 'TRANSFER' CHECK (payment_method IN ('TRANSFER','DIRECT_DEBIT','CARD')),
  payment_terms_days INTEGER NOT NULL DEFAULT 30,
  po_required INTEGER NOT NULL DEFAULT 1,
  match_keywords TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS purchase_orders (
  id TEXT PRIMARY KEY,
  number TEXT NOT NULL UNIQUE,
  vendor_id TEXT NOT NULL REFERENCES vendors(id),
  description TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('ONE_OFF','SUBSCRIPTION')),
  period TEXT CHECK (period IN ('MONTHLY','QUARTERLY','YEARLY')),
  amount_cents INTEGER NOT NULL,
  tolerance_pct REAL NOT NULL DEFAULT 5,
  cost_center TEXT NOT NULL REFERENCES cost_centers(code),
  gl_account TEXT NOT NULL REFERENCES gl_accounts(code),
  valid_from TEXT NOT NULL,
  valid_to TEXT,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('DRAFT','OPEN','CLOSED')),
  requested_by TEXT REFERENCES users(id),
  approved_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ap_invoices (
  id TEXT PRIMARY KEY,
  vendor_id TEXT REFERENCES vendors(id),
  vendor_name_raw TEXT,
  invoice_number TEXT NOT NULL,
  invoice_date TEXT NOT NULL,
  due_date TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'EUR',
  net_cents INTEGER NOT NULL,
  vat_cents INTEGER NOT NULL,
  gross_cents INTEGER NOT NULL,
  po_id TEXT REFERENCES purchase_orders(id),
  status TEXT NOT NULL CHECK (status IN ('RECEIVED','EXCEPTION','PENDING_APPROVAL','APPROVED','SCHEDULED','PAID','REJECTED','DUPLICATE')),
  source TEXT NOT NULL CHECK (source IN ('UBL','PDF_AI','MANUAL')),
  file_name TEXT,
  extraction_confidence REAL,
  checks_json TEXT,
  required_approvals_json TEXT,
  entered_by TEXT REFERENCES users(id),
  received_at TEXT NOT NULL,
  approved_at TEXT,
  paid_at TEXT,
  payment_run_id TEXT,
  posted INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS ap_invoices_status ON ap_invoices(status);
CREATE INDEX IF NOT EXISTS ap_invoices_vendor ON ap_invoices(vendor_id, invoice_number);

CREATE TABLE IF NOT EXISTS ap_invoice_lines (
  id TEXT PRIMARY KEY,
  invoice_id TEXT NOT NULL REFERENCES ap_invoices(id) ON DELETE CASCADE,
  description TEXT NOT NULL,
  quantity REAL NOT NULL DEFAULT 1,
  net_cents INTEGER NOT NULL,
  vat_code TEXT NOT NULL,
  vat_cents INTEGER NOT NULL,
  gl_account TEXT REFERENCES gl_accounts(code),
  cost_center TEXT REFERENCES cost_centers(code)
);

CREATE TABLE IF NOT EXISTS approvals (
  id TEXT PRIMARY KEY,
  invoice_id TEXT NOT NULL REFERENCES ap_invoices(id) ON DELETE CASCADE,
  role TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id),
  decision TEXT NOT NULL CHECK (decision IN ('APPROVED','REJECTED')),
  comment TEXT,
  decided_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS payment_runs (
  id TEXT PRIMARY KEY,
  reference TEXT NOT NULL UNIQUE,
  execution_date TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('EXPORTED','RECONCILED')),
  total_cents INTEGER NOT NULL,
  item_count INTEGER NOT NULL,
  xml TEXT NOT NULL,
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS payment_run_items (
  id TEXT PRIMARY KEY,
  payment_run_id TEXT NOT NULL REFERENCES payment_runs(id),
  invoice_id TEXT NOT NULL REFERENCES ap_invoices(id),
  end_to_end_id TEXT NOT NULL UNIQUE,
  amount_cents INTEGER NOT NULL
);

-- Receivables: CaredIn's own platform-fee invoices (ServiceFactuur), imported from the platform.
CREATE TABLE IF NOT EXISTS ar_invoices (
  id TEXT PRIMARY KEY,
  invoice_number TEXT NOT NULL UNIQUE,
  customer_name TEXT NOT NULL,
  customer_kvk TEXT,
  customer_email TEXT,
  invoice_date TEXT NOT NULL,
  due_date TEXT NOT NULL,
  hours REAL,
  net_cents INTEGER NOT NULL,
  vat_cents INTEGER NOT NULL,
  gross_cents INTEGER NOT NULL,
  paid_at TEXT,
  paid_source TEXT,
  reminder_at TEXT,
  notice_at TEXT,
  final_notice_at TEXT,
  imported_at TEXT NOT NULL,
  posted INTEGER NOT NULL DEFAULT 0
);

-- Pass-through monitor: professional (zzp) invoices to institutions. Read-only for CaredIn: no money flows.
CREATE TABLE IF NOT EXISTS zzp_invoices (
  id TEXT PRIMARY KEY,
  invoice_number TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL CHECK (kind IN ('DECLARATIE','VERZAMELFACTUUR')),
  professional TEXT NOT NULL,
  institution TEXT NOT NULL,
  status TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  submitted_at TEXT,
  approved_at TEXT,
  accepted_at TEXT,
  sent_at TEXT,
  due_date TEXT,
  paid_at TEXT,
  paid_confirmed_by TEXT,
  factored_to TEXT,
  collection_needed INTEGER NOT NULL DEFAULT 0,
  imported_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS bank_statements (
  id TEXT PRIMARY KEY,
  statement_id TEXT NOT NULL UNIQUE,
  iban TEXT NOT NULL,
  from_date TEXT,
  to_date TEXT,
  opening_cents INTEGER,
  closing_cents INTEGER,
  file_name TEXT,
  imported_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS bank_transactions (
  id TEXT PRIMARY KEY,
  statement_id TEXT NOT NULL REFERENCES bank_statements(id),
  booking_date TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  counterparty_name TEXT,
  counterparty_iban TEXT,
  remittance TEXT,
  end_to_end_id TEXT,
  match_type TEXT NOT NULL DEFAULT 'NONE' CHECK (match_type IN ('NONE','AP_INVOICE','AR_INVOICE','BANK_FEE')),
  match_id TEXT,
  match_confidence REAL,
  match_reason TEXT,
  status TEXT NOT NULL DEFAULT 'UNMATCHED' CHECK (status IN ('UNMATCHED','SUGGESTED','MATCHED','IGNORED'))
);

CREATE TABLE IF NOT EXISTS journal_entries (
  id TEXT PRIMARY KEY,
  entry_date TEXT NOT NULL,
  source_type TEXT NOT NULL,
  source_id TEXT NOT NULL,
  description TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (source_type, source_id)
);

CREATE TABLE IF NOT EXISTS journal_lines (
  id TEXT PRIMARY KEY,
  entry_id TEXT NOT NULL REFERENCES journal_entries(id) ON DELETE CASCADE,
  account TEXT NOT NULL REFERENCES gl_accounts(code),
  debit_cents INTEGER NOT NULL DEFAULT 0,
  credit_cents INTEGER NOT NULL DEFAULT 0,
  vat_code TEXT,
  vat_box TEXT,
  vat_base_cents INTEGER,
  cost_center TEXT
);

CREATE TABLE IF NOT EXISTS audit_log (
  id TEXT PRIMARY KEY,
  at TEXT NOT NULL,
  actor TEXT,
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_id TEXT,
  detail TEXT
);
CREATE INDEX IF NOT EXISTS audit_entity ON audit_log(entity, entity_id);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
