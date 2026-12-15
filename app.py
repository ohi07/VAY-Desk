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
    yield


app = FastAPI(title="VAY Desk", version="0.1.0", lifespan=lifespan)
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


@app.get("/api/desk")
def overview():
    with database() as query:
        return {table: [dict(row) for row in query(f"SELECT * FROM {table} ORDER BY id DESC")]
                for table in ("assets", "tickets")}


@app.post("/api/assets", status_code=201)
def register(a: Asset):
    try:
        with database() as query:
            return dict(query("INSERT INTO assets(tag,name,owner,state) VALUES (?,?,?,?) RETURNING *",
                              (a.tag.upper(), a.name, a.owner, a.state)).fetchone())
    except UniqueError:
        raise HTTPException(409, "Asset tag already registered")


@app.post("/api/tickets", status_code=201)
def create(t: Ticket):
    with database() as query:
        if t.asset_id is not None and not query("SELECT id FROM assets WHERE id=?", (t.asset_id,)).fetchone():
            raise HTTPException(422, "Unknown asset")
        return dict(query("""INSERT INTO tickets(title,requester,details,priority,asset_id,agent,status)
                             VALUES (?,?,?,?,?,'','Open') RETURNING *""",
                          (t.title, t.requester, t.details, t.priority, t.asset_id)).fetchone())


def update(sql, args):
    with database() as query:
        row = query(sql, args).fetchone()
        if not row:
            raise HTTPException(404, "Record missing")
        return dict(row)


@app.put("/api/assets/{id}/assignment")
def assign(id: int, a: Assignment):
    return update("UPDATE assets SET owner=?, state=? WHERE id=? RETURNING *", (a.owner, a.state, id))


@app.put("/api/tickets/{id}/triage")
def triage(id: int, t: Triage):
    return update("UPDATE tickets SET agent=?, status=? WHERE id=? RETURNING *", (t.agent, t.status, id))


if os.path.isdir("dist"):
    app.mount("/", StaticFiles(directory="dist", html=True))
