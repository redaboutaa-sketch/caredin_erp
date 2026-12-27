# Finance Hub: production runbook

| | |
|---|---|
| **Status** | Prepared, **not executed**. No production server, database or account has been created. |
| **Version** | 0.1, 27 December 2026 |
| **Scope** | The Finance Hub only. Nothing here touches the CaredIn platform. |

This is the procedure to put the Finance Hub in production, to operate it, and to bring it back after an incident. Every step that creates something real, costs money or handles real data is marked **STOP**: it needs a named person's go-ahead first.

What was tried before writing this, and what was not, is in §9.

## 1. What runs where

```mermaid
flowchart LR
  U[Finance staff] -- HTTPS --> T[Traefik on the VPS]
  T --> A[Finance Hub container]
  A -- TLS, certificate checked --> D[(Managed PostgreSQL, EU)]
  A -- HTTPS --> S[Supabase Auth, EU]
  A -. HTTPS, once its API exists .-> P[CaredIn platform]
  C[Daily job on the VPS] -- encrypted dump --> B[Backup storage, EU]
  D --> C
```

| Part | Where | Holds |
|---|---|---|
| Finance Hub | One container on the VPS, behind the existing Traefik | Nothing: it is read-only and stateless |
| Database | Managed PostgreSQL, Frankfurt (Supabase, its own project) | All business data |
| Sign-in | Supabase Auth, same project | E-mail addresses and password hashes of finance staff |
| Backups | Encrypted files on the VPS, copied to a second EU location | A full copy of the database, unreadable without the private key |

The demo stays a separate installation with its own database. A production installation refuses to start on a demo database and the reverse (see the README, "Demo and production").

## 2. Decisions needed before anything is created

| # | Decision | Who | Why it blocks |
|---|---|---|---|
| D1 | Processor agreements (art. 28 GDPR) with the database provider and the VPS host, and both added to CaredIn's processing register | CaredIn | No real data before this |
| D2 | Country of the VPS (must be in the EU) and who administers it | CaredIn / consultant | Hosting rule |
| D3 | Production host name (for example `finance.caredin.nl`) and who manages the DNS | CaredIn | Certificates, sign-in links |
| D4 | The people who get access, and their roles (owner, finance manager, clerk, budget owners) | CaredIn owner | First start creates one owner only |
| D5 | Two-step sign-in: required from day one, or added after go-live | CaredIn owner | Not built yet; recommended for a tool that prepares payments |
| D6 | Reading PDF invoices with an AI service: stays off unless EU processing is guaranteed | CaredIn owner | Documents would leave the installation |
| D7 | Where the backup private key is kept, by whom, and the second backup location | CaredIn owner | Without the key no backup can be read |
| D8 | Chart of accounts, cost centers and annual budgets: the first start creates the same ones as the demo | Finance | Budgets are demonstration values; there is no settings screen yet |

## 3. First installation

### 3.1 Database and sign-in — **STOP: creates a paid, real service (D1, D2)**

1. Create a **new** Supabase project in **Frankfurt (eu-central-1)**. Do not reuse the platform's project or the demo's.
2. Database password: generate it in the dashboard, store it in the password manager. It never goes into a chat, a ticket or the repository.
3. Close the web API on the data. The Finance Hub talks to the database directly and never through Supabase's data API:
   - in the API settings, remove `public` from the exposed schemas (or switch the Data API off);
   - as a second lock, the Finance Hub turns on row-level security without any policy on every table at each start, so the public key gives access to nothing even if the first lock is forgotten.
4. Authentication settings: switch **public sign-up off**; e-mail and password only; minimum password length 12; set the site URL to the production address (D3).
5. E-mail templates (invitation, password reset): point the link to `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=invite` and `...&type=recovery`.
6. Download the database's certificate authority file from the database settings; it becomes `db-ca.crt` on the server.
7. Note the **session** connection string (port 5432). The transaction pooler (port 6543) must not be used: the Finance Hub relies on transactions and locks.

### 3.2 Server

Prerequisites on the VPS: Docker with Compose, the existing Traefik with an HTTPS entry point and a certificate resolver, `age` and `cron`. A DNS A record for the host name (D3) points to the VPS.

```bash
git clone https://github.com/redaboutaa-sketch/caredin_erp.git && cd caredin_erp/deploy/production
```

```bash
cp .env.example .env && chmod 600 .env
```

Fill in `.env` on the server, by hand. Copy `db-ca.crt` next to it.

| Setting | Value |
|---|---|
| `DOMAIN`, `APP_URL` | The host name, and the same with `https://` |
| `TRAEFIK_NETWORK`, `TRAEFIK_ENTRYPOINT`, `TRAEFIK_CERTRESOLVER` | As configured in the Traefik already on the server |
| `RELEASE` | The git tag or commit being deployed |
| `DATABASE_URL` | The session connection string, without `sslmode` |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY` | From the project's API settings (the anon key is public, the service key is never used) |
| `INITIAL_OWNER_*`, `COMPANY_*` | The first owner (D4) and the company with its IBAN. Read once, on the first start |
| `BACKUP_*` | See §5 |

Leave `CAREDIN_API_*` empty: the platform's finance API does not exist yet. Never set a `DEMO_*` variable or `ERP_TODAY`: the server refuses to start with them.

### 3.3 First start — **STOP: creates the production database content**

```bash
sudo docker compose up -d --build
```

```bash
sudo docker compose logs -f app
```

The first start applies the migrations, marks the database as production, and creates the chart of accounts, the cost centers, the company and one owner. It creates no demo data. If a setting is wrong the server refuses to start and the log says which one; nothing is left half-done in the database.

Then:

1. In Supabase, invite the owner's e-mail address. The owner sets a password through the link and signs in.
2. The owner adds the other people in **Users and roles**, then invites each of them in Supabase with the same e-mail address.
3. Remove the `INITIAL_OWNER_*` and `COMPANY_*` lines from `.env`.

### 3.4 Checks after the first start

| Check | Expected |
|---|---|
| `https://<host>/api/health` | `{"status":"ok"}` |
| `https://<host>/` without a session | Redirect to `/login` |
| `/samples`, `/monthly-invoice` | 404 |
| No "Demo" banner, no role switcher, no reset button | |
| A second person with the clerk role | Cannot open Users and roles, cannot create a payment run |
| Audit trail | Shows the installation, the sign-ins and the role changes |
| With the anon key, a request to Supabase's data API for `users` | Refused or empty |

## 4. Go-live gate — **STOP**

Real data (supplier invoices, IBANs, bank statements) may enter only when every line is true and the CaredIn owner has said so in writing:

- [ ] D1 to D8 decided and recorded.
- [ ] §3.4 checks done by someone other than the person who installed.
- [ ] A backup was made **and restored** (§5), and the private key is where D7 says.
- [ ] Two people can sign in; at least one owner and one finance manager.
- [ ] Budgets and cost-center owners corrected (D8).
- [ ] The first week runs in parallel with the current way of working: payments are still checked against the bank by hand before any SEPA file is uploaded.

Connecting to the CaredIn platform is a **separate** go-live, later, once its finance API exists and has been tested on a preview with seed data (docs/05 §11): first read-only for 2 to 4 weeks, then payment reports.

## 5. Backups and restore

Two independent layers:

1. **The provider's own backups** (daily; point-in-time recovery is a paid option). Check the retention of the chosen plan.
2. **Our own encrypted dump**, daily, kept 35 days, readable only with a private key that is not on the server.

Set up once:

```bash
age-keygen -o finance-hub-backup-key.txt
```

Run that on the key holder's machine, not on the server. Put the **public** key (`age1...`) in `.env` as `BACKUP_AGE_RECIPIENT`. The private key file goes where D7 says, in two places.

Daily job on the VPS (`sudo crontab -e`):

```
17 2 * * * cd /path/to/caredin_erp/deploy/production && ./backup.sh >> /var/log/finance-hub-backup.log 2>&1
```

The script refuses to write an unencrypted backup and discards a suspiciously small one. Copy `BACKUP_DIR` to a second EU location (D7).

**Restore test — every month, and before go-live.** On a machine that has the private key:

```bash
./restore-check.sh finance-hub-<date>.dump.age finance-hub-backup-key.txt
```

It restores into a throw-away database and prints the counts and the date of the newest audit line. It never touches production.

**Real restore — STOP: overwrites production.** Stop the app (`sudo docker compose stop app`), restore into a **new, empty** database with `pg_restore --no-owner --no-privileges`, point `DATABASE_URL` to it, start the app, run the §3.4 checks. Keep the damaged database until the cause is understood.

What a restore loses: everything since the last backup (at most one day with our dump; less with point-in-time recovery). Bank statements and supplier invoices can be imported again; approvals given in between must be given again.

## 6. Updates and rollback

```bash
git fetch && git checkout <tag>
```

```bash
RELEASE=<tag> sudo docker compose up -d --build
```

Migrations run at start, under a lock, in one transaction: a failed migration leaves the database as it was and the server does not start. Take a backup before any release that contains a new file in `db/migrations/`.

Rollback: check out the previous tag and start again. This is safe only if the release added no migration; otherwise restore the backup taken before the release (§5).

## 7. Monitoring

| What | How | Act when |
|---|---|---|
| Server up and database reachable | An external monitor on `/api/health` every minute | Two failures in a row |
| Container restarts | `sudo docker compose ps`, `logs app` | "Configuration refused" or "Refusing to start" |
| Backups | The backup log, and the age of the newest file | No new file for 26 hours |
| Certificate | Traefik renews it; the monitor checks expiry | Less than 14 days left |
| Collection from the platform (later) | Receivables screen | "No collection for over an hour" |
| Payment reports (later) | Bank screen | "Refused" or "stopped" lines |
| Refused sign-ins | Audit trail, action `SIGN_IN_REFUSED` | Repeated attempts on one address |

## 8. Incidents

| Situation | First action |
|---|---|
| Suspected intrusion or leaked secret | Stop the app. Rotate the database password, the Supabase keys and the platform key. Keep the logs. Tell the CaredIn owner at once: a personal data breach must be assessed and, if needed, reported to the Dutch authority within 72 hours. |
| A person leaves | The owner deactivates them in Users and roles (immediate), then removes their Supabase account. |
| The only owner is unavailable | No screen can do this by design. A database administrator changes the role of one named user, with a written request from CaredIn's management, and records it. |
| Wrong payment run created | Do not upload the SEPA file. A run is only a file until the bank receives it. |
| Database unreachable | The health check turns red; the app shows errors and changes nothing. Check the provider's status, then the connection settings. |
| Data damaged | §5, real restore. |

Secrets live in `.env` on the server (mode 600) and in the password manager, nowhere else. Rotate them at each departure of someone who knew them, and at least yearly.

## 9. What was verified, and what was not

Verified on 27 December 2026, on a development machine, with fictitious data:

- the built server in production mode against PostgreSQL 16: first start, sign-in against a stand-in authentication server, refusals of wrong configurations, health check, security headers;
- an encrypted connection to the database with the certificate checked, and a refusal with the wrong authority;
- row-level security on every table after start;
- `backup.sh` and `restore-check.sh` with local PostgreSQL tools: encrypted dump, restore, counts; refusal without a public key;
- `docker compose config` accepts the production file.

**Not verified:**

- the Docker image was never built and the container never started (no Docker daemon on the development machine), so the read-only file system, the health check inside the container and the Traefik labels are untested;
- nothing was tried against a real Supabase project: sign-in, invitation and reset links, the certificate authority file, the data API lock;
- the backup scripts in their default Docker mode, and against a managed database;
- the Traefik on the VPS: its network, entry point and resolver names are assumptions to fill in.

Do the first installation on a throw-away Supabase project and host name first, run §3.4, then repeat for real.
