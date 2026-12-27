-- Automatic collection from the CaredIn platform and payment write-back
-- (docs/05-integration-spec.md, phase B).

-- Invoices collected through the API keep the platform's own id. The platform
-- stays the source: the Finance Hub never changes these invoices.
ALTER TABLE ar_invoices ADD COLUMN platform_id TEXT UNIQUE;
ALTER TABLE ar_invoices ADD COLUMN platform_updated_at TEXT;
ALTER TABLE ar_invoices ADD COLUMN platform_paid_at TEXT;
ALTER TABLE ar_invoices ADD COLUMN platform_paid_by TEXT;

-- Professionals' invoices: a read-only view. A number exists only once the
-- professional has agreed, so it can be empty.
ALTER TABLE zzp_invoices ADD COLUMN platform_id TEXT UNIQUE;
ALTER TABLE zzp_invoices ADD COLUMN bundle_id TEXT;
ALTER TABLE zzp_invoices ALTER COLUMN invoice_number DROP NOT NULL;

-- One line per collected resource, plus the line 'job' that holds the lease
-- so that two servers never collect at the same time.
CREATE TABLE integration_sync (
  resource TEXT PRIMARY KEY,
  updated_since TEXT,
  last_run_at TEXT,
  last_success_at TEXT,
  last_error TEXT,
  last_counts TEXT,
  lease_until TEXT
);

-- Payments to report to the platform. Only for CaredIn's own invoices: the
-- foreign key makes a line for a professional's invoice impossible.
CREATE TABLE payment_writebacks (
  id TEXT PRIMARY KEY,
  ar_invoice_id TEXT NOT NULL REFERENCES ar_invoices(id),
  bank_transaction_id TEXT NOT NULL UNIQUE REFERENCES bank_transactions(id),
  invoice_number TEXT NOT NULL,
  paid_at TEXT NOT NULL,
  amount_cents BIGINT NOT NULL,
  bank_reference TEXT NOT NULL UNIQUE,
  counterparty_name TEXT,
  status TEXT NOT NULL CHECK (status IN ('AWAITING_RELEASE','PENDING','SENT','REFUSED','NOT_SENT','STOPPED')),
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TEXT,
  last_code TEXT,
  last_error TEXT,
  released_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL,
  sent_at TEXT
);
CREATE INDEX payment_writebacks_due ON payment_writebacks (status, next_attempt_at);
