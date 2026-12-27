-- Support desk demo. The support database holds conversations and what the
-- support team did. It holds no customer record: persons, shifts and invoices
-- are read from the platform when a screen needs them, by account id.
-- Instants are stored as milliseconds since 1970 (UTC).

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('SUPPORT_LEAD','SUPPORT_AGENT','IT_ADMIN','AI_ASSISTANT')),
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);

CREATE TABLE topics (
  name TEXT PRIMARY KEY,
  colour TEXT NOT NULL CHECK (colour IN ('red','orange','green','grey')),
  no_ai INTEGER NOT NULL DEFAULT 0,
  restricted INTEGER NOT NULL DEFAULT 0,
  position INTEGER NOT NULL
);

CREATE TABLE questions (
  id INTEGER PRIMARY KEY,
  -- Platform account id. Empty for a sender who is not linked to an account yet.
  account_id TEXT,
  contact_index INTEGER NOT NULL DEFAULT 0,
  sender_name TEXT,
  sender_via TEXT,
  channel TEXT NOT NULL,
  subject TEXT NOT NULL,
  topic_suggested TEXT,
  topic TEXT REFERENCES topics(name),
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','progress','wait_customer','wait_it','solved')),
  manual_colour TEXT CHECK (manual_colour IN ('red','orange','green','grey')),
  shift_id TEXT,
  restricted INTEGER NOT NULL DEFAULT 0,
  phone_menu INTEGER,
  received_at BIGINT NOT NULL,
  first_reply_at BIGINT,
  solved_at BIGINT,
  clock_used_min DOUBLE PRECISION NOT NULL DEFAULT 0,
  clock_since BIGINT,
  draft TEXT,
  alerted INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX questions_status ON questions (status);

CREATE TABLE messages (
  id TEXT PRIMARY KEY,
  -- Order of arrival, for messages stored in the same millisecond.
  seq BIGINT GENERATED ALWAYS AS IDENTITY,
  question_id INTEGER NOT NULL REFERENCES questions(id),
  at BIGINT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('in','out','note','sys','signal')),
  channel TEXT,
  body TEXT NOT NULL,
  author_id TEXT REFERENCES users(id)
);
CREATE INDEX messages_question ON messages (question_id, at);

-- Only the name of a file is kept in this demo. A removed attachment keeps its
-- row so the thread shows that something was deleted, and why.
CREATE TABLE attachments (
  id TEXT PRIMARY KEY,
  message_id TEXT NOT NULL REFERENCES messages(id),
  name TEXT NOT NULL,
  removed INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE alerts (
  id TEXT PRIMARY KEY,
  at BIGINT NOT NULL,
  question_id INTEGER NOT NULL REFERENCES questions(id),
  sent INTEGER NOT NULL,
  why TEXT NOT NULL
);

-- Blocking an account takes two people: support asks, IT decides.
CREATE TABLE block_requests (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  question_id INTEGER REFERENCES questions(id),
  reason TEXT NOT NULL,
  requested_by TEXT NOT NULL REFERENCES users(id),
  requested_at BIGINT NOT NULL,
  decided_by TEXT REFERENCES users(id),
  decided_at BIGINT,
  decision TEXT CHECK (decision IN ('APPROVED','REFUSED')),
  CHECK (decided_by IS NULL OR decided_by <> requested_by)
);

CREATE TABLE canned_replies (
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  topic TEXT NOT NULL,
  informal TEXT NOT NULL,
  business TEXT NOT NULL
);

-- Signals received from the platform: identifiers and statuses, never a name or a message.
CREATE TABLE signals (
  id TEXT PRIMARY KEY,
  at BIGINT NOT NULL,
  type TEXT NOT NULL,
  entity_id TEXT,
  question_id INTEGER REFERENCES questions(id),
  detail TEXT NOT NULL
);

-- Who looked at which card, used which button, changed what.
CREATE TABLE audit_log (
  id TEXT PRIMARY KEY,
  at BIGINT NOT NULL,
  actor_id TEXT,
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_id TEXT,
  detail TEXT
);
CREATE INDEX audit_at ON audit_log (at DESC);
