import hashlib
import secrets
import time
from fastapi import Depends
from fastapi.security import HTTPBearer
import os
import sqlite3
from contextlib import asynccontextmanager, contextmanager
from typing import Annotated, Literal

from fastapi import FastAPI, HTTPException
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, StringConstraints

URL = os.getenv("DATABASE_URL")
if URL:
    import psycopg
    from psycopg.rows import dict_row
    UniqueError = psycopg.errors.UniqueViolation
else:
    UniqueError = sqlite3.IntegrityError


@contextmanager
def database():
    if URL:
        db = psycopg.connect(URL, row_factory=dict_row)
    else:
        db = sqlite3.connect(os.getenv("DB_FILE", "desk.db"))
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA foreign_keys=ON")
    try:
        with db:
            yield lambda sql, args=(): db.execute(sql.replace("?", "%s") if URL else sql, args)
    finally:
        db.close()


@asynccontextmanager
async def lifespan(app):
    identity = "SERIAL" if URL else "INTEGER"
    with database() as query:
        query(f"""CREATE TABLE IF NOT EXISTS assets (
            id {identity} PRIMARY KEY, tag TEXT UNIQUE NOT NULL,
            name TEXT NOT NULL, owner TEXT NOT NULL, state TEXT NOT NULL)""")
        query(f"""CREATE TABLE IF NOT EXISTS tickets (
            id {identity} PRIMARY KEY, title TEXT NOT NULL, requester TEXT NOT NULL,
            details TEXT NOT NULL, priority TEXT NOT NULL, asset_id INTEGER REFERENCES assets,
            agent TEXT NOT NULL, status TEXT NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)""")
        query("""CREATE TABLE IF NOT EXISTS accounts (
            username TEXT PRIMARY KEY, salt TEXT NOT NULL, verifier TEXT NOT NULL, role TEXT NOT NULL)""")
        query("""CREATE TABLE IF NOT EXISTS sessions (
            fingerprint TEXT PRIMARY KEY, username TEXT REFERENCES accounts, expires BIGINT NOT NULL)""")
        query("""CREATE TABLE IF NOT EXISTS submissions (
            ticket_id INTEGER PRIMARY KEY REFERENCES tickets, username TEXT REFERENCES accounts)""")
        if not query("SELECT username FROM accounts LIMIT 1").fetchone():
            password = os.getenv("ADMIN_PASSWORD", "")
            if not 12 <= len(password) <= 128:
                raise RuntimeError("Set ADMIN_PASSWORD to 12–128 characters before first startup")
            add_account(query, "admin", password, "admin")
    yield


app = FastAPI(title="VAY Desk", version="0.2.0", lifespan=lifespan)
Required = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=150)]
Short = Annotated[str, StringConstraints(strip_whitespace=True, max_length=150)]


class Record(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Assignment(Record):
    owner: Short = ""
    state: Literal["Available", "In use", "Repair", "Retired"] = "Available"


class Asset(Assignment):
    tag: Required
    name: Required


class Ticket(Record):
    title: Required
    requester: Required
    details: Annotated[str, StringConstraints(max_length=4000)] = ""
    priority: Literal["Low", "Normal", "High", "Urgent"] = "Normal"
    asset_id: int | None = None


class Triage(Record):
    agent: Short = ""
    status: Literal["Open", "In progress", "Resolved"]


def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


def password_hash(password, salt):
    return hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt),
                          n=2**15, r=8, p=3, maxmem=64*1024**2).hex()


def add_account(query, username, password, role):
    salt = secrets.token_hex(16)
    query("INSERT INTO accounts(username,salt,verifier,role) VALUES (?,?,?,?)",
          (username, salt, password_hash(password, salt), role))


class Credentials(Record):
    username: Annotated[str, StringConstraints(pattern=r"^[a-z0-9_.-]{1,40}$")]
    password: Annotated[str, StringConstraints(min_length=12, max_length=128)]


class Account(Credentials):
    role: Literal["admin", "technician", "employee"]


@app.post("/api/login")
def login(body: Credentials):
    with database() as query:
        row = query("SELECT * FROM accounts WHERE username=?", (body.username,)).fetchone()
        candidate = password_hash(body.password, row["salt"] if row else "00"*16)
        if not row or not secrets.compare_digest(candidate, row["verifier"]):
            raise HTTPException(401, "Invalid credentials")
        token = secrets.token_urlsafe(32)
        now = int(time.time())
        query("DELETE FROM sessions WHERE expires<=?", (now,))
        query("INSERT INTO sessions VALUES (?,?,?)", (digest(token), body.username, now+28800))
        return dict(token=token, username=body.username, role=row["role"])


def current(auth=Depends(HTTPBearer(auto_error=False))):
    if auth:
        with database() as query:
            user = query("""SELECT username, role, fingerprint FROM accounts
                            JOIN sessions USING(username) WHERE fingerprint=? AND expires>?""",
                         (digest(auth.credentials), int(time.time()))).fetchone()
            if user:
                return dict(user)
    raise HTTPException(401, "Sign in required")


def staff(user=Depends(current)):
    if user["role"] == "employee":
        raise HTTPException(403, "Staff only")
    return user


@app.post("/api/logout")
def logout(user=Depends(current)):
    with database() as query:
        query("DELETE FROM sessions WHERE fingerprint=?", (user["fingerprint"],))
    return {"ok": True}


@app.post("/api/users", status_code=201)
def provision(body: Account, user=Depends(staff)):
    if user["role"] != "admin":
        raise HTTPException(403, "Admin only")
    try:
        with database() as query:
            add_account(query, body.username, body.password, body.role)
    except UniqueError:
        raise HTTPException(409, "Username already taken")
    return dict(username=body.username, role=body.role)


@app.get("/api/desk")
def overview(user=Depends(current)):
    with database() as query:
        if user["role"] == "employee":
            rows = query("""SELECT t.* FROM tickets t JOIN submissions s ON t.id=s.ticket_id
                            WHERE s.username=? ORDER BY t.id DESC""", (user["username"],))
            return {"assets": [], "tickets": [dict(r) for r in rows]}
        return {table: [dict(row) for row in query(f"SELECT * FROM {table} ORDER BY id DESC")]
                for table in ("assets", "tickets")}


@app.post("/api/assets", status_code=201)
def register(a: Asset, user=Depends(staff)):
    try:
        with database() as query:
            return dict(query("INSERT INTO assets(tag,name,owner,state) VALUES (?,?,?,?) RETURNING *",
                              (a.tag.upper(), a.name, a.owner, a.state)).fetchone())
    except UniqueError:
        raise HTTPException(409, "Asset tag already registered")


@app.post("/api/tickets", status_code=201)
def create(t: Ticket, user=Depends(current)):
    if user["role"] == "employee":
        if t.asset_id is not None:
            raise HTTPException(403, "Only staff can link assets")
        t.requester = user["username"]
    with database() as query:
        if t.asset_id is not None and not query("SELECT id FROM assets WHERE id=?", (t.asset_id,)).fetchone():
            raise HTTPException(422, "Unknown asset")
        ticket = dict(query("""INSERT INTO tickets(title,requester,details,priority,asset_id,agent,status)
                             VALUES (?,?,?,?,?,'','Open') RETURNING *""",
                          (t.title, t.requester, t.details, t.priority, t.asset_id)).fetchone())
        query("INSERT INTO submissions VALUES (?,?)", (ticket["id"], user["username"]))
        return ticket


def update(sql, args):
    with database() as query:
        row = query(sql, args).fetchone()
        if not row:
            raise HTTPException(404, "Record missing")
        return dict(row)


@app.put("/api/assets/{id}/assignment")
def assign(id: int, a: Assignment, user=Depends(staff)):
    return update("UPDATE assets SET owner=?, state=? WHERE id=? RETURNING *", (a.owner, a.state, id))


@app.put("/api/tickets/{id}/triage")
def triage(id: int, t: Triage, user=Depends(staff)):
    return update("UPDATE tickets SET agent=?, status=? WHERE id=? RETURNING *", (t.agent, t.status, id))


if os.path.isdir("dist"):
    app.mount("/", StaticFiles(directory="dist", html=True))
