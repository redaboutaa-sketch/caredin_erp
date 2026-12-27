# Support trial: Chatwoot on a VPS

Installs Chatwoot (community edition, pinned version) on a VPS in the EU, behind the
Traefik that already runs there. This is the first of the two tool trials decided in
[`docs/11`](../../docs/11-support-outils-architecture.md).

**Status: installed once, on 27 December 2026**, on a VPS that already ran Traefik and
other applications. Install, first administrator, two-step sign-in and a first backup
worked; what that installation showed is folded into this page. Still not done anywhere:
restoring a backup, and an upgrade.

**Invented data only.** No real customer, conversation or phone number goes into this
installation until the conditions at the end of this page are met.

## What you need

| Need | Detail |
|---|---|
| VPS in an EU data centre | 2 vCPU, 8 GB memory, 40 GB disk. With 4 GB it starts but leaves little room; do not share 4 GB with another application |
| Docker with Compose | `docker compose version` answers |
| Traefik already running | Its Docker network name, HTTPS entry point and certificate resolver |
| A host name | For example `support-trial.<domain>`, pointing to the VPS |
| `age` | For the backups: `apt install age` |
| An `age` key pair | Made on your own computer; only the public key goes to the server |

## Install

1. **Copy this folder to the server**, for example to `/opt/caredin-support`.

2. **Fill in the settings.**

   ```bash
   cp .env.example .env && chmod 600 .env
   ```

   Set the host name twice (`DOMAIN`, `FRONTEND_URL`), the three Traefik values, and
   generate the six secrets on the server with the commands written in the file.

3. **Check the file before anything starts.** It says what is missing or still an
   example, and never prints a value.

   ```bash
   ./preflight.sh
   ```

4. **Create the database.** Run once; it is also the upgrade command.

   ```bash
   docker compose run --rm rails bundle exec rails db:chatwoot_prepare
   ```

   > **Stop point 1.** The command must end with exit code 0 (`echo $?`). If it does not,
   > stop and keep the output: nothing is exposed yet.
   >
   > One message is expected on an empty database and is harmless:
   > `Failed to configure AI Agents SDK: ... relation "installation_configs" does not exist`.

5. **Start.**

   ```bash
   docker compose up -d
   ```

   ```bash
   docker compose ps
   ```

   > **Stop point 2.** Within two minutes `rails`, `postgres` and `redis` show `healthy`
   > and `sidekiq` shows `running`. Otherwise read `docker compose logs rails`.

6. **Create the first administrator at once.** Until this is done, the first visitor to
   the address can create it. Open `https://<host name>` and fill in the form with a
   personal address and a long password.

   > **Stop point 3.** Sign out, then check that the sign-in page offers no way to create
   > an account, and that `http://` redirects to `https://`.

7. **Turn on two-step sign-in** for that administrator (Profile settings), then sign out
   and sign in again with the six-digit code, to know that it works before it is needed.
   If the option is missing, the three `ACTIVE_RECORD_ENCRYPTION_` values are not set.

### If Docker has no address range left

On a server with many Docker networks, a start can fail with "all predefined address
pools have been fully subnetted". Choose a free private range, set `INTERNAL_SUBNET` in
`.env`, and add `-f docker-compose.yml -f docker-compose.subnet.yml` to every
`docker compose` command on this page. `docker network inspect $(docker network ls -q)`
shows the ranges in use.

## Backups

```bash
./backup.sh
```

Writes two encrypted files (database, uploaded files) to `BACKUP_DIR` and deletes those
older than `BACKUP_KEEP_DAYS`. Schedule it daily, for example:

```
15 3 * * * cd /opt/caredin-support && ./backup.sh >> /var/log/caredin-support-backup.log 2>&1
```

Copy the files off the server: a backup that only lives next to the data it protects is
lost with it.

**Keep a copy of `.env` too, in a safe place off the server.** It is not in the backups,
on purpose: they would then hold their own keys. Without its `SECRET_KEY_BASE` and
`ACTIVE_RECORD_ENCRYPTION_` values, a restored database cannot be signed in to with
two-step sign-in.

> **Stop point 4.** On your own computer, with the private key, run
> `./restore-check.sh <database file> <private key>`. It must end with
> "Restore check passed". A backup that was never restored is a hope, not a backup.

`restore-check.sh` covers the database. The uploaded files are a plain tar archive:
`age -d -i <private key> <files backup> | tar -tf -` lists them.

## Upgrade

1. Run `./backup.sh`.
2. Change `CHATWOOT_VERSION` in `.env` (keep the `-ce` ending).
3. `docker compose pull`
4. `docker compose run --rm rails bundle exec rails db:chatwoot_prepare`
5. `docker compose up -d`

To go back: restore the backup. A database that was upgraded does not run with the older version.

## Stop and remove

```bash
docker compose down
```

keeps the data. Removing the trial for good also means deleting the three volumes
`caredin-support-storage`, `caredin-support-postgres`, `caredin-support-redis` and the
backup folder; do that deliberately, by name.

## What leaves the server

- **Version check.** Chatwoot asks its vendor's server for the latest version and sends
  the installation's host name and version. Usage figures are switched off
  (`DISABLE_TELEMETRY`).
- **Push notifications.** Switched off (`ENABLE_PUSH_RELAY_SERVER=false`), because they
  would pass through the vendor's servers outside the EU. The mobile app then shows new
  messages only when open.
- **Outgoing e-mail**, through the provider you set.
- **Do not turn on** the AI features, or any channel (WhatsApp, e-mail, social), during
  the trial on invented data: each one is a new processor and a new decision.

## Settings for the trial

Done on screen after installation, with invented people. They mirror the rules of the
demonstration in [`support/`](../../support/README.md).

| Rule | In Chatwoot | Limit to note during the trial |
|---|---|---|
| Opening hours | Inbox settings, business hours, Europe/Amsterdam | Public holidays are not known to the tool |
| Topics | Labels, one per topic | |
| Roles | Administrator and agent; custom roles are not in the community edition | No role without personal data for IT |
| Canned replies | Canned responses, copied from the demonstration | Still need the legal review |
| Reply deadlines by colour | Not in the community edition (paid feature) | To be done by the gateway, or decide to pay for it |
| Language check before sending | Not in the tool | Gateway |
| Deleting identity documents on arrival | Not in the tool; a message can be deleted by API | Gateway |
| Restricted safety and fraud list | A separate inbox with its own members | Check that search and reports do not show it |
| No button towards assigning, rates or payments | Nothing to configure | Keep it that way: no automation rule that does it |

The gateway does not exist yet. Until it does, this installation shows what the tool does
alone, which is what the trial protocol of `docs/11` §3 measures.

## Before any real conversation

- Processor agreement with the hosting provider, and the VPS confirmed in the EU.
- Data protection impact assessment for support.
- Personal accounts with two-step sign-in for everyone; no shared account.
- Backups scheduled, copied off the server, and restored once.
- Someone named to apply security updates to the VPS and to Chatwoot.
- The open decisions of `docs/08` and `docs/11` (retention, on-call for the urgent line,
  who may open the restricted list).
