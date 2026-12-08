from contextlib import contextmanager
import os
import sqlite3
from pathlib import Path
from typing import Iterator

from app.auth import hash_password


DEFAULT_DATABASE_PATH = Path(__file__).resolve().parents[1] / "data" / "app.db"
DEVELOPMENT_USERS = (
    ("alex@peopleflow.local", "Alex Kim", "hr", "People Lead", "People"),
    ("lana@peopleflow.local", "Lana Steiner", "hr", "People Partner", "People"),
    ("olivia@peopleflow.local", "Olivia Rhye", "employee", "Product Designer", "Design"),
    ("phoenix@peopleflow.local", "Phoenix Baker", "employee", "Engineering Lead", "Engineering"),
)


@contextmanager
def get_connection() -> Iterator[sqlite3.Connection]:
    database_path = Path(os.environ.get("DATABASE_PATH", DEFAULT_DATABASE_PATH))
    database_path.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(database_path)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    try:
        yield connection
        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


def initialize_database() -> None:
    with get_connection() as connection:
        connection.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY,
                email TEXT NOT NULL UNIQUE COLLATE NOCASE,
                name TEXT NOT NULL,
                role TEXT NOT NULL CHECK (role IN ('hr', 'employee')),
                title TEXT NOT NULL,
                team TEXT NOT NULL,
                password_hash TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS sessions (
                token_hash TEXT PRIMARY KEY,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                created_at INTEGER NOT NULL,
                expires_at INTEGER NOT NULL
            );
            CREATE INDEX IF NOT EXISTS sessions_expires_at_idx
                ON sessions(expires_at);
            """
        )

        app_environment = os.environ.get("APP_ENV", "development").lower()
        seed_password = os.environ.get("PEOPLEFLOW_DEV_SEED_PASSWORD")
        if app_environment != "development" or not seed_password:
            return
        if len(seed_password) < 12:
            raise ValueError(
                "PEOPLEFLOW_DEV_SEED_PASSWORD must be at least 12 characters"
            )

        connection.executemany(
            """
            INSERT OR IGNORE INTO users (email, name, role, title, team, password_hash)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            [
                (*user, hash_password(seed_password))
                for user in DEVELOPMENT_USERS
            ],
        )
