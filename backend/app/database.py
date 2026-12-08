from contextlib import contextmanager
import os
import sqlite3
import time
from pathlib import Path
from typing import Iterator

from app.auth import hash_password


DEFAULT_DATABASE_PATH = Path(__file__).resolve().parents[1] / "data" / "app.db"
DEVELOPMENT_USERS = (
    ("alex@peopleflow.local", "Alex Kim", "hr", "People Lead", "People", 120),
    ("lana@peopleflow.local", "Lana Steiner", "hr", "People Partner", "People", 90),
    ("olivia@peopleflow.local", "Olivia Rhye", "employee", "Product Designer", "Design", 640),
    ("phoenix@peopleflow.local", "Phoenix Baker", "employee", "Engineering Lead", "Engineering", 510),
)
DEVELOPMENT_BADGES = (
    ("kind-spirit", "Kind spirit", "For showing thoughtful care.", "badge-rose"),
    ("idea-person", "Idea person", "For sharing bright ideas.", "badge-gold"),
    ("team-player", "Team player", "For making the team stronger.", "badge-mint"),
    ("curious-mind", "Curious mind", "For staying open and learning.", "badge-blue"),
    ("problem-solver", "Problem solver", "For finding a thoughtful way forward.", "badge-gold"),
)


@contextmanager
def get_connection() -> Iterator[sqlite3.Connection]:
    database_path = Path(os.environ.get("DATABASE_PATH", DEFAULT_DATABASE_PATH))
    database_path.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(database_path, timeout=10)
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


def _ensure_column(
    connection: sqlite3.Connection,
    table: str,
    column: str,
    definition: str,
) -> None:
    columns = {
        row["name"]
        for row in connection.execute(f"PRAGMA table_info({table})").fetchall()
    }
    if column not in columns:
        connection.execute(f"ALTER TABLE {table} ADD COLUMN {column} {definition}")


def _seed_business_records(connection: sqlite3.Connection) -> None:
    now = int(time.time())
    users = {
        row["email"]: row["id"]
        for row in connection.execute("SELECT id, email FROM users").fetchall()
    }
    badges = {
        row["slug"]: row["id"]
        for row in connection.execute("SELECT id, slug FROM badges").fetchall()
    }

    seeded_submissions = (
        (
            "seed-flex-hours",
            "PF-2408",
            "olivia@peopleflow.local",
            "Feedback",
            "Flexible hours for the design team",
            "I would love to explore a flexible start time for our team, especially on days with early client calls.",
            "In review",
            "",
            2,
        ),
        (
            "seed-quiet-space",
            "PF-2391",
            "phoenix@peopleflow.local",
            "Complaint",
            "Quiet space near the studio",
            "The open studio can get a little loud during focus time. Could we add a quiet room or phone booths?",
            "Action taken",
            "Thanks for raising this. We have reserved the small meeting room as a focus space each afternoon.",
            8,
        ),
        (
            "seed-onboarding-thanks",
            "PF-2210",
            "olivia@peopleflow.local",
            "Appreciation",
            "A thank-you for Phoenix",
            "Phoenix went above and beyond to help onboard our new teammates this month.",
            "Resolved",
            "Appreciation shared with Phoenix and added to their PeopleFlow profile.",
            28,
        ),
    )
    for seed_key, reference, email, kind, title, summary, status, response, days_ago in seeded_submissions:
        user_id = users.get(email)
        if user_id is None:
            continue
        created_at = now - days_ago * 24 * 60 * 60
        connection.execute(
            """
            INSERT OR IGNORE INTO submissions
                (seed_key, reference, user_id, type, title, summary, status, response,
                 responded_by, created_at, updated_at, responded_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                seed_key,
                reference,
                user_id,
                kind,
                title,
                summary,
                status,
                response or None,
                users.get("alex@peopleflow.local") if response else None,
                created_at,
                created_at + 60 * 60 if response else created_at,
                created_at + 60 * 60 if response else None,
            ),
        )

    seeded_appreciations = (
        (
            "seed-kind-spirit",
            "alex@peopleflow.local",
            "olivia@peopleflow.local",
            "kind-spirit",
            "For making every new teammate feel right at home.",
            3,
        ),
        (
            "seed-problem-solver",
            "lana@peopleflow.local",
            "phoenix@peopleflow.local",
            "problem-solver",
            "For always finding a thoughtful solution when we get stuck.",
            7,
        ),
        (
            "seed-team-player",
            "olivia@peopleflow.local",
            "phoenix@peopleflow.local",
            "team-player",
            "For jumping in and making a tough week feel lighter.",
            12,
        ),
        (
            "seed-idea-person",
            "phoenix@peopleflow.local",
            "olivia@peopleflow.local",
            "idea-person",
            "For bringing so much curiosity and care to our work.",
            30,
        ),
    )
    for seed_key, sender_email, recipient_email, badge_slug, message, days_ago in seeded_appreciations:
        sender_id = users.get(sender_email)
        recipient_id = users.get(recipient_email)
        badge_id = badges.get(badge_slug)
        if sender_id is None or recipient_id is None or badge_id is None:
            continue
        connection.execute(
            """
            INSERT OR IGNORE INTO appreciations
                (seed_key, sender_user_id, recipient_user_id, badge_id, message, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (
                seed_key,
                sender_id,
                recipient_id,
                badge_id,
                message,
                now - days_ago * 24 * 60 * 60,
            ),
        )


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
                password_hash TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'Active',
                bio TEXT NOT NULL DEFAULT '',
                joined_at INTEGER NOT NULL DEFAULT 0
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
        _ensure_column(connection, "users", "status", "TEXT NOT NULL DEFAULT 'Active'")
        _ensure_column(connection, "users", "bio", "TEXT NOT NULL DEFAULT ''")
        _ensure_column(connection, "users", "joined_at", "INTEGER NOT NULL DEFAULT 0")

        connection.executescript(
            """
            CREATE TABLE IF NOT EXISTS submissions (
                id INTEGER PRIMARY KEY,
                seed_key TEXT UNIQUE,
                reference TEXT NOT NULL UNIQUE,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                type TEXT NOT NULL CHECK (type IN ('Feedback', 'Complaint', 'Appreciation')),
                title TEXT NOT NULL,
                summary TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'In review'
                    CHECK (status IN ('In review', 'Resolved', 'Action taken')),
                response TEXT,
                responded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL,
                responded_at INTEGER
            );
            CREATE INDEX IF NOT EXISTS submissions_user_created_idx
                ON submissions(user_id, created_at DESC);
            CREATE INDEX IF NOT EXISTS submissions_status_created_idx
                ON submissions(status, created_at DESC);
            CREATE TABLE IF NOT EXISTS badges (
                id INTEGER PRIMARY KEY,
                slug TEXT NOT NULL UNIQUE,
                name TEXT NOT NULL,
                description TEXT NOT NULL,
                tone TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS appreciations (
                id INTEGER PRIMARY KEY,
                seed_key TEXT UNIQUE,
                sender_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                recipient_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                badge_id INTEGER NOT NULL REFERENCES badges(id),
                message TEXT NOT NULL,
                created_at INTEGER NOT NULL
            );
            CREATE INDEX IF NOT EXISTS appreciations_recipient_created_idx
                ON appreciations(recipient_user_id, created_at DESC);
            """
        )

        now = int(time.time())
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
            INSERT OR IGNORE INTO users
                (email, name, role, title, team, password_hash, status, joined_at)
            VALUES (?, ?, ?, ?, ?, ?, 'Active', ?)
            """,
            [
                (
                    email,
                    name,
                    role,
                    title,
                    team,
                    hash_password(seed_password),
                    now - days_ago * 24 * 60 * 60,
                )
                for email, name, role, title, team, days_ago in DEVELOPMENT_USERS
            ],
        )
        for email, _, _, _, _, days_ago in DEVELOPMENT_USERS:
            connection.execute(
                """
                UPDATE users SET joined_at = ?
                WHERE email = ? AND joined_at = 0
                """,
                (now - days_ago * 24 * 60 * 60, email),
            )
        connection.executemany(
            """
            INSERT OR IGNORE INTO badges (slug, name, description, tone)
            VALUES (?, ?, ?, ?)
            """,
            DEVELOPMENT_BADGES,
        )
        _seed_business_records(connection)
