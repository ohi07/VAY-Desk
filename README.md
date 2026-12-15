# VAY Desk

A local IT helpdesk and equipment register built with React, FastAPI and PostgreSQL. Version 0.1.0.

## Start on Windows

With Docker Desktop running in Linux container mode, open PowerShell in a new working directory.

```powershell
git clone https://github.com/ohi07/VAY-Desk.git
Set-Location VAY-Desk
"DB_PASSWORD=$([guid]::NewGuid().ToString('N'))" | Set-Content -Encoding ascii .env
docker compose up --build -d
```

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

## Scope

Single-operator prototype. Anyone with access can read and edit all records. Keep the loopback binding and use sample data. Before shared deployment add authentication, role permissions, audit history, migrations and backups. The dashboard loads all records and refreshes on save or manual refresh.
