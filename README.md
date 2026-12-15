# VAY Desk

A local IT helpdesk and equipment register built with React, FastAPI and PostgreSQL. Version 0.4.0 · [MIT License](LICENSE) · [CI](https://github.com/ohi07/VAY-Desk/actions)

## Start on Windows

With Docker Desktop running in Linux container mode, open PowerShell in a new working directory.

```powershell
git clone https://github.com/ohi07/VAY-Desk.git
Set-Location VAY-Desk
"DB_PASSWORD=$([guid]::NewGuid().ToString('N'))" | Set-Content -Encoding ascii .env
"ADMIN_PASSWORD=$([guid]::NewGuid().ToString('N'))" | Add-Content -Encoding ascii .env
docker compose up --build -d
```

Sign in as `admin` using ADMIN_PASSWORD from .env. Keep this file private. On other platforms set both variables to separate random alphanumeric strings of 32 characters.

**Upgrading from 0.1** Keep the existing .env and DB_PASSWORD. Back up PostgreSQL, pull main, run only the ADMIN_PASSWORD line once, then rebuild with Docker Compose. Existing tickets remain staff-only because old requester names were unverified. Changing ADMIN_PASSWORD after initialization does not reset the account.

Create .env once. Keep the same password for the existing PostgreSQL volume. On other platforms, put DB_PASSWORD followed by an equals sign and a random alphanumeric password in .env.

Open [VAY Desk](http://127.0.0.1:8000) or the [API explorer](http://127.0.0.1:8000/docs). Run `docker compose logs -f desk` for startup diagnostics. Stop with `docker compose down` and restart with `docker compose up -d`. The named volume retains records.

## Try a support case

1. Under Assets, register PC-001, assign it to a user and choose In use.
2. Open Tickets and create a high priority ticket for a flickering display. Link PC-001.
3. Select the ticket, enter a technician and choose In progress. Save, then reopen it and mark it Resolved.
4. Search Assets for PC-001 and open the device to see the case in its history.

## Development

The Docker build bundles the React client with esbuild. FastAPI serves the UI and JSON API on the same port. PostgreSQL stores both tables with a foreign key from tickets to assets. Tables are created at startup. Without DATABASE_URL the API uses SQLite for development.

With Python 3.12 in a virtual environment, run `pip install -r requirements.txt httpx==0.28.1` then `python -m unittest -v`. Tests use temporary databases. CI also builds the containers and exercises the PostgreSQL API.

## Access and limitations

| Role | Access |
| --- | --- |
| Employee | Submit tickets and read their own submissions |
| Technician | Read and triage all tickets, manage assets and link devices when creating tickets |
| Admin | Technician permissions plus account creation via Add user |

Usernames use lowercase letters, digits, dots, underscores and hyphens. Passwords require 12–128 characters. Each login issues an eight-hour bearer token held in page memory. Reloading requires another login. Sign out revokes the current token. For API calls send an Authorization header with Bearer followed by the token from POST /api/login.

Use locally with sample data. Password reset, account deactivation, login throttling, HTTPS, audit logs and automated backups remain future work. Technician and asset owner fields are descriptive text. They do not grant permissions.

## Contributing

Open an issue or submit a pull request with tests. Run the unit suite first. The Chrome smoke test uses a fresh disposable database and creates test records. CI runs it automatically on pushes and pull requests. Never include credentials or real support records.

## Ticket activity in v0.3

Open a saved ticket to reply, upload a file or review activity. Select Reload to fetch new entries. Replies and files are immediately visible to staff and the submitting employee. There are no private notes. Each saved triage update records the resulting status and technician.

Attachments are stored in the database. Each file is limited to 5 MiB. PNG, JPEG, PDF and UTF-8 TXT files receive basic format checks only. There is no malware scanner or aggregate storage quota. Use trusted sample files.

To upgrade from v0.2, back up the database, retain your .env and volume, then run `git pull --ff-only` and `docker compose up --build -d`. The activity table is added at startup. History begins with v0.3 and earlier changes are not reconstructed.

## Dashboard in v0.4

Select a chart label to filter the table. Charts summarize all records available to your account, while the footer shows how many match the current filters. Search, combine filters or sort the results. Reset clears the filters and restores newest first. Use Refresh to fetch changes.

The sidebar collapses automatically on smaller screens. Use the moon or sun icon to switch themes. Only the theme preference is stored in local storage. To update from v0.3 keep your .env and volume, pull main and rebuild with `docker compose up --build -d`. No schema changes are required.
