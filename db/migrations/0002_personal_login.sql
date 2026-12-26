-- Personal login: each person signs in with their own account (Supabase Auth).
-- auth_id is the identity provider's user id, bound at the first sign-in of an
-- invited e-mail address. A deactivated user keeps its history but cannot sign in or act.

ALTER TABLE users ADD COLUMN active INTEGER NOT NULL DEFAULT 1;
ALTER TABLE users ADD COLUMN auth_id TEXT UNIQUE;
ALTER TABLE users ADD COLUMN created_at TEXT;
ALTER TABLE users ADD COLUMN last_login_at TEXT;
CREATE UNIQUE INDEX users_email_lower ON users (lower(email));
