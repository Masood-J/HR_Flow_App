from contextlib import asynccontextmanager
from datetime import datetime, timezone
import os
import time
import sqlite3
import secrets
from typing import AsyncIterator, Literal

from fastapi import Cookie, Depends, FastAPI, HTTPException, Response
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from app.auth import (
    create_session_token,
    hash_password,
    hash_session_token,
    verify_password,
)
from app.database import get_connection, initialize_database


SESSION_COOKIE_NAME = "peopleflow_session"
SESSION_TTL_SECONDS = 7 * 24 * 60 * 60
DUMMY_PASSWORD_HASH = hash_password("unavailable-" + os.urandom(32).hex())


class HealthResponse(BaseModel):
    status: Literal["ok"]
    database: Literal["connected"]


class LoginRequest(BaseModel):
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=1, max_length=1024)


class UserProfile(BaseModel):
    id: int
    email: str
    name: str
    role: Literal["hr", "employee"]
    title: str
    team: str
    initials: str
    status: str
    bio: str
    joined_at: int


class ProfileUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=100)
    bio: str | None = Field(default=None, max_length=500)


class EmployeeCreate(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    email: str = Field(min_length=3, max_length=254)
    title: str = Field(min_length=2, max_length=100)
    team: str = Field(min_length=2, max_length=80)


class EmployeeUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=2, max_length=100)
    team: str | None = Field(default=None, min_length=2, max_length=80)
    status: Literal["Active", "On leave", "Inactive"] | None = None


class SubmissionCreate(BaseModel):
    type: Literal["Feedback", "Complaint", "Appreciation"]
    title: str = Field(min_length=3, max_length=160)
    summary: str = Field(min_length=3, max_length=3000)
    recipient_email: str | None = Field(default=None, max_length=254)
    badge_slug: str | None = Field(default=None, max_length=80)


class SubmissionUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=3, max_length=160)
    summary: str | None = Field(default=None, min_length=3, max_length=3000)
    status: Literal["In review", "Resolved", "Action taken"] | None = None
    response: str | None = Field(default=None, max_length=3000)


class AppreciationCreate(BaseModel):
    recipient_email: str = Field(min_length=3, max_length=254)
    badge_slug: str = Field(min_length=1, max_length=80)
    message: str = Field(min_length=3, max_length=1000)


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    initialize_database()
    yield


app = FastAPI(title="HR Flow API", version="0.1.0", lifespan=lifespan)
cors_origins = [
    origin.strip()
    for origin in os.environ.get(
        "PEOPLEFLOW_CORS_ORIGINS",
        "http://localhost:3000,http://127.0.0.1:3000",
    ).split(",")
    if origin.strip()
]
if "*" in cors_origins:
    raise ValueError("PEOPLEFLOW_CORS_ORIGINS must not contain a wildcard")
app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def user_profile(row: sqlite3.Row) -> UserProfile:
    initials = "".join(part[0] for part in row["name"].split()[:2]).upper()
    return UserProfile(
        id=row["id"],
        email=row["email"],
        name=row["name"],
        role=row["role"],
        title=row["title"],
        team=row["team"],
        initials=initials,
        status=row["status"],
        bio=row["bio"],
        joined_at=row["joined_at"],
    )


def require_hr(user: UserProfile) -> None:
    if user.role != "hr":
        raise HTTPException(status_code=403, detail="HR access required")


def format_date(timestamp: int) -> str:
    return datetime.fromtimestamp(timestamp, timezone.utc).strftime("%b %d, %Y").replace(" 0", " ")


def submission_payload(row: sqlite3.Row) -> dict[str, object]:
    return {
        "record_id": row["id"],
        "id": row["reference"],
        "title": row["title"],
        "type": row["type"],
        "date": format_date(row["created_at"]),
        "created_at": row["created_at"],
        "status": row["status"],
        "summary": row["summary"],
        "response": row["response"],
        "responded_at": row["responded_at"],
        "employee_id": row["user_id"],
        "employee_name": row["employee_name"],
        "employee_email": row["employee_email"],
        "employee_title": row["employee_title"],
        "employee_team": row["employee_team"],
        "employee_initials": "".join(
            part[0] for part in row["employee_name"].split()[:2]
        ).upper(),
    }


def submission_query(
    connection: sqlite3.Connection,
    where: str = "",
    parameters: tuple[int, ...] = (),
    limit: int | None = None,
) -> list[dict[str, object]]:
    limit_clause = " LIMIT ?" if limit is not None else ""
    query_parameters = (*parameters, limit) if limit is not None else parameters
    rows = connection.execute(
        f"""
        SELECT s.*, u.name AS employee_name, u.email AS employee_email,
               u.title AS employee_title, u.team AS employee_team
        FROM submissions s
        JOIN users u ON u.id = s.user_id
        {where}
        ORDER BY s.created_at DESC, s.id DESC
        {limit_clause}
        """,
        query_parameters,
    ).fetchall()
    return [submission_payload(row) for row in rows]


def secure_cookie_enabled() -> bool:
    app_environment = os.environ.get("APP_ENV", "development").lower()
    return os.environ.get(
        "PEOPLEFLOW_COOKIE_SECURE",
        "true" if app_environment == "production" else "false",
    ).lower() in {"1", "true", "yes"}


def get_current_user(
    session_token: str | None = Cookie(default=None, alias=SESSION_COOKIE_NAME),
) -> UserProfile:
    if not session_token:
        raise HTTPException(status_code=401, detail="Not authenticated")

    now = int(time.time())
    with get_connection() as connection:
        row = connection.execute(
            """
            SELECT users.*
            FROM sessions
            JOIN users ON users.id = sessions.user_id
            WHERE sessions.token_hash = ? AND sessions.expires_at > ?
            """,
            (hash_session_token(session_token), now),
        ).fetchone()

    if row is None:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return user_profile(row)


@app.post("/api/auth/login", response_model=UserProfile)
def login(credentials: LoginRequest, response: Response) -> UserProfile:
    email = credentials.email.strip().lower()
    now = int(time.time())

    with get_connection() as connection:
        connection.execute("DELETE FROM sessions WHERE expires_at <= ?", (now,))
        row = connection.execute(
            "SELECT * FROM users WHERE email = ?",
            (email,),
        ).fetchone()
        password_hash = row["password_hash"] if row is not None else DUMMY_PASSWORD_HASH
        password_matches = verify_password(credentials.password, password_hash)
        if row is None or not password_matches or row["status"] in {"Pending invite", "Inactive"}:
            raise HTTPException(status_code=401, detail="Invalid email or password")

        session_token = create_session_token()
        connection.execute(
            """
            INSERT INTO sessions (token_hash, user_id, created_at, expires_at)
            VALUES (?, ?, ?, ?)
            """,
            (
                hash_session_token(session_token),
                row["id"],
                now,
                now + SESSION_TTL_SECONDS,
            ),
        )
        profile = user_profile(row)

    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=session_token,
        httponly=True,
        secure=secure_cookie_enabled(),
        samesite="lax",
        path="/",
        max_age=SESSION_TTL_SECONDS,
    )
    response.headers["Cache-Control"] = "no-store"
    return profile


@app.get("/api/auth/me", response_model=UserProfile)
def current_user(
    response: Response,
    user: UserProfile = Depends(get_current_user),
) -> UserProfile:
    response.headers["Cache-Control"] = "no-store"
    return user


@app.post("/api/auth/logout")
def logout(
    response: Response,
    session_token: str | None = Cookie(default=None, alias=SESSION_COOKIE_NAME),
) -> dict[str, str]:
    if session_token:
        with get_connection() as connection:
            connection.execute(
                "DELETE FROM sessions WHERE token_hash = ?",
                (hash_session_token(session_token),),
            )

    response.delete_cookie(
        key=SESSION_COOKIE_NAME,
        path="/",
        httponly=True,
        secure=secure_cookie_enabled(),
        samesite="lax",
    )
    response.headers["Cache-Control"] = "no-store"
    return {"status": "ok"}


@app.get("/api/health", response_model=HealthResponse)
def health_check() -> HealthResponse:
    try:
        with get_connection() as connection:
            connection.execute("SELECT 1")
    except sqlite3.Error as error:
        raise HTTPException(
            status_code=503,
            detail="SQLite database is unavailable",
        ) from error

    return HealthResponse(status="ok", database="connected")


@app.get("/api/profile", response_model=UserProfile)
def get_profile(user: UserProfile = Depends(get_current_user)) -> UserProfile:
    with get_connection() as connection:
        row = connection.execute("SELECT * FROM users WHERE id = ?", (user.id,)).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Profile not found")
    return user_profile(row)


@app.patch("/api/profile", response_model=UserProfile)
def update_profile(
    updates: ProfileUpdate,
    user: UserProfile = Depends(get_current_user),
) -> UserProfile:
    fields = updates.model_dump(exclude_unset=True)
    if not fields:
        return user
    if any(value is None for value in fields.values()):
        raise HTTPException(status_code=422, detail="Profile fields cannot be null")
    if "name" in fields and fields["name"] is not None:
        fields["name"] = fields["name"].strip()
        if len(fields["name"]) < 2:
            raise HTTPException(status_code=422, detail="Name must be at least 2 characters")
    if "bio" in fields and fields["bio"] is not None:
        fields["bio"] = fields["bio"].strip()
    assignments = ", ".join(f"{field} = ?" for field in fields)
    with get_connection() as connection:
        connection.execute(
            f"UPDATE users SET {assignments} WHERE id = ?",
            (*fields.values(), user.id),
        )
        row = connection.execute("SELECT * FROM users WHERE id = ?", (user.id,)).fetchone()
    return user_profile(row)


@app.get("/api/employees")
def list_employees(user: UserProfile = Depends(get_current_user)) -> dict[str, object]:
    require_hr(user)
    with get_connection() as connection:
        rows = connection.execute(
            """
            SELECT * FROM users
            WHERE role = 'employee'
            ORDER BY name COLLATE NOCASE
            """
        ).fetchall()
    return {
        "employees": [user_profile(row).model_dump() for row in rows],
        "total": len(rows),
        "active": sum(row["status"] == "Active" for row in rows),
        "on_leave": sum(row["status"] == "On leave" for row in rows),
        "pending_invites": sum(row["status"] == "Pending invite" for row in rows),
    }


@app.post("/api/employees", status_code=201)
def create_employee(
    employee: EmployeeCreate,
    user: UserProfile = Depends(get_current_user),
) -> UserProfile:
    require_hr(user)
    email = employee.email.strip().lower()
    if "@" not in email or email.startswith("@") or email.endswith("@"):
        raise HTTPException(status_code=422, detail="Enter a valid work email")
    name = employee.name.strip()
    title = employee.title.strip()
    team = employee.team.strip()
    if len(name) < 2 or len(title) < 2 or len(team) < 2:
        raise HTTPException(status_code=422, detail="Name, title, and team are required")
    now = int(time.time())
    with get_connection() as connection:
        try:
            cursor = connection.execute(
                """
                INSERT INTO users
                    (email, name, role, title, team, password_hash, status, bio, joined_at)
                VALUES (?, ?, 'employee', ?, ?, ?, 'Pending invite', '', ?)
                """,
                (
                    email,
                    name,
                    title,
                    team,
                    hash_password(secrets.token_urlsafe(32)),
                    now,
                ),
            )
        except sqlite3.IntegrityError as error:
            raise HTTPException(status_code=409, detail="An account with this email already exists") from error
        row = connection.execute("SELECT * FROM users WHERE id = ?", (cursor.lastrowid,)).fetchone()
    return user_profile(row)


@app.patch("/api/employees/{employee_id}", response_model=UserProfile)
def update_employee(
    employee_id: int,
    updates: EmployeeUpdate,
    user: UserProfile = Depends(get_current_user),
) -> UserProfile:
    require_hr(user)
    fields = updates.model_dump(exclude_unset=True)
    if not fields:
        raise HTTPException(status_code=422, detail="No employee changes supplied")
    if any(value is None for value in fields.values()):
        raise HTTPException(status_code=422, detail="Employee fields cannot be null")
    for field in ("title", "team"):
        if field in fields:
            fields[field] = fields[field].strip()
            if len(fields[field]) < 2:
                raise HTTPException(status_code=422, detail=f"{field.title()} is required")
    with get_connection() as connection:
        row = connection.execute(
            "SELECT * FROM users WHERE id = ? AND role = 'employee'",
            (employee_id,),
        ).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="Employee not found")
        assignments = ", ".join(f"{field} = ?" for field in fields)
        connection.execute(
            f"UPDATE users SET {assignments} WHERE id = ?",
            (*fields.values(), employee_id),
        )
        updated = connection.execute("SELECT * FROM users WHERE id = ?", (employee_id,)).fetchone()
    return user_profile(updated)


@app.get("/api/submissions")
def list_submissions(user: UserProfile = Depends(get_current_user)) -> dict[str, object]:
    with get_connection() as connection:
        if user.role == "hr":
            records = submission_query(connection)
        else:
            records = submission_query(connection, "WHERE s.user_id = ?", (user.id,))
    return {"submissions": records}


@app.get("/api/submissions/{submission_id}")
def get_submission(
    submission_id: int,
    user: UserProfile = Depends(get_current_user),
) -> dict[str, object]:
    where = "WHERE s.id = ?" if user.role == "hr" else "WHERE s.id = ? AND s.user_id = ?"
    parameters: tuple[int, ...] = (submission_id,) if user.role == "hr" else (submission_id, user.id)
    with get_connection() as connection:
        rows = connection.execute(
            f"""
            SELECT s.*, u.name AS employee_name, u.email AS employee_email,
                   u.title AS employee_title, u.team AS employee_team
            FROM submissions s JOIN users u ON u.id = s.user_id
            {where}
            """,
            parameters,
        ).fetchall()
    if not rows:
        raise HTTPException(status_code=404, detail="Submission not found")
    return submission_payload(rows[0])


@app.post("/api/submissions", status_code=201)
def create_submission(
    submission: SubmissionCreate,
    user: UserProfile = Depends(get_current_user),
) -> dict[str, object]:
    if user.role != "employee":
        raise HTTPException(status_code=403, detail="Only employees can submit feedback")
    title = submission.title.strip()
    summary = submission.summary.strip()
    if len(title) < 3 or len(summary) < 3:
        raise HTTPException(status_code=422, detail="Title and summary are required")
    now = int(time.time())
    with get_connection() as connection:
        connection.execute("BEGIN IMMEDIATE")
        if submission.type == "Appreciation":
            if not submission.recipient_email or not submission.badge_slug:
                raise HTTPException(
                    status_code=422,
                    detail="Choose a teammate and a badge for appreciation",
                )
            recipient = connection.execute(
                """
                SELECT id FROM users
                WHERE email = ? AND role = 'employee' AND status = 'Active'
                """,
                (submission.recipient_email.strip().lower(),),
            ).fetchone()
            badge = connection.execute(
                "SELECT id FROM badges WHERE slug = ?", (submission.badge_slug,)
            ).fetchone()
            if recipient is None or badge is None or recipient["id"] == user.id:
                raise HTTPException(status_code=422, detail="Choose a valid teammate and badge")
        elif submission.recipient_email or submission.badge_slug:
            raise HTTPException(
                status_code=422,
                detail="Recipient and badge are only valid for appreciation",
            )
        last_reference = connection.execute(
            """
            SELECT MAX(CAST(substr(reference, 4) AS INTEGER))
            FROM submissions WHERE reference GLOB 'PF-[0-9]*'
            """
        ).fetchone()[0]
        reference = f"PF-{max(2400, last_reference or 2400) + 1}"
        cursor = connection.execute(
            """
            INSERT INTO submissions
                (reference, user_id, type, title, summary, status, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, 'In review', ?, ?)
            """,
            (
                reference,
                user.id,
                submission.type,
                title,
                summary,
                now,
                now,
            ),
        )
        if submission.type == "Appreciation":
            connection.execute(
                """
                INSERT INTO appreciations
                    (sender_user_id, recipient_user_id, badge_id, message, created_at)
                VALUES (?, ?, ?, ?, ?)
                """,
                (user.id, recipient["id"], badge["id"], summary, now),
            )
        new_id = cursor.lastrowid
        row = connection.execute(
            """
            SELECT s.*, u.name AS employee_name, u.email AS employee_email,
                   u.title AS employee_title, u.team AS employee_team
            FROM submissions s JOIN users u ON u.id = s.user_id
            WHERE s.id = ?
            """,
            (new_id,),
        ).fetchone()
    return submission_payload(row)


@app.patch("/api/submissions/{submission_id}")
def update_submission(
    submission_id: int,
    updates: SubmissionUpdate,
    user: UserProfile = Depends(get_current_user),
) -> dict[str, object]:
    fields = updates.model_dump(exclude_unset=True)
    if not fields:
        raise HTTPException(status_code=422, detail="No submission changes supplied")
    if user.role != "hr" and ("status" in fields or "response" in fields):
        raise HTTPException(status_code=403, detail="Only HR can respond to submissions")
    if any(fields.get(field) is None for field in ("title", "summary", "status") if field in fields):
        raise HTTPException(status_code=422, detail="Submission fields cannot be null")
    for field in ("title", "summary"):
        if field in fields:
            fields[field] = fields[field].strip()
            if not fields[field]:
                raise HTTPException(status_code=422, detail=f"{field.title()} cannot be empty")
    if "response" in fields and fields["response"] is not None:
        fields["response"] = fields["response"].strip()
        if not fields["response"]:
            raise HTTPException(status_code=422, detail="Response cannot be empty")
    with get_connection() as connection:
        row = connection.execute(
            "SELECT * FROM submissions WHERE id = ?",
            (submission_id,),
        ).fetchone()
        if row is None or (user.role != "hr" and row["user_id"] != user.id):
            raise HTTPException(status_code=404, detail="Submission not found")
        if user.role != "hr" and row["status"] != "In review":
            raise HTTPException(status_code=409, detail="Only submissions in review can be edited")
        if user.role == "hr":
            if "response" in fields:
                fields["responded_by"] = user.id
                fields["responded_at"] = int(time.time())
            elif "status" in fields and fields["status"] != "In review":
                fields["responded_by"] = user.id
                fields["responded_at"] = int(time.time())
        fields["updated_at"] = int(time.time())
        assignments = ", ".join(f"{field} = ?" for field in fields)
        connection.execute(
            f"UPDATE submissions SET {assignments} WHERE id = ?",
            (*fields.values(), submission_id),
        )
        updated = connection.execute(
            """
            SELECT s.*, u.name AS employee_name, u.email AS employee_email,
                   u.title AS employee_title, u.team AS employee_team
            FROM submissions s JOIN users u ON u.id = s.user_id
            WHERE s.id = ?
            """,
            (submission_id,),
        ).fetchone()
    return submission_payload(updated)


@app.get("/api/badges")
def list_badges(user: UserProfile = Depends(get_current_user)) -> dict[str, object]:
    with get_connection() as connection:
        badges = connection.execute(
            """
            SELECT b.id, b.slug, b.name, b.description, b.tone,
                   COUNT(a.id) AS earned_count
            FROM badges b
            LEFT JOIN appreciations a ON a.badge_id = b.id
            GROUP BY b.id
            ORDER BY b.name
            """
        ).fetchall()
    return {"badges": [dict(row) for row in badges]}


@app.get("/api/appreciations")
def list_appreciations(user: UserProfile = Depends(get_current_user)) -> dict[str, object]:
    with get_connection() as connection:
        where = "" if user.role == "hr" else "WHERE a.recipient_user_id = ? OR a.sender_user_id = ?"
        parameters: tuple[int, ...] = () if user.role == "hr" else (user.id, user.id)
        rows = connection.execute(
            f"""
            SELECT a.id, a.message, a.created_at, sender.name AS sender_name,
                   recipient.name AS recipient_name, recipient.id AS recipient_id,
                   recipient.team AS recipient_team, recipient.email AS recipient_email,
                   b.slug AS badge_slug, b.name AS badge_name, b.tone AS badge_tone
            FROM appreciations a
            JOIN users sender ON sender.id = a.sender_user_id
            JOIN users recipient ON recipient.id = a.recipient_user_id
            JOIN badges b ON b.id = a.badge_id
            {where}
            ORDER BY a.created_at DESC, a.id DESC
            """,
            parameters,
        ).fetchall()
    records = [
        {
            **dict(row),
            "date": format_date(row["created_at"]),
            "recipient_initials": "".join(
                part[0] for part in row["recipient_name"].split()[:2]
            ).upper(),
        }
        for row in rows
    ]
    return {"appreciations": records}


@app.post("/api/appreciations", status_code=201)
def create_appreciation(
    appreciation: AppreciationCreate,
    user: UserProfile = Depends(get_current_user),
) -> dict[str, object]:
    message = appreciation.message.strip()
    if len(message) < 3:
        raise HTTPException(status_code=422, detail="Appreciation message is required")
    now = int(time.time())
    with get_connection() as connection:
        recipient = connection.execute(
            """
            SELECT id FROM users
            WHERE email = ? AND role = 'employee' AND status = 'Active'
            """,
            (appreciation.recipient_email.strip().lower(),),
        ).fetchone()
        badge = connection.execute(
            "SELECT id FROM badges WHERE slug = ?", (appreciation.badge_slug,)
        ).fetchone()
        if recipient is None or badge is None or recipient["id"] == user.id:
            raise HTTPException(status_code=422, detail="Choose a valid teammate and badge")
        cursor = connection.execute(
            """
            INSERT INTO appreciations
                (sender_user_id, recipient_user_id, badge_id, message, created_at)
            VALUES (?, ?, ?, ?, ?)
            """,
            (user.id, recipient["id"], badge["id"], message, now),
        )
        record_id = cursor.lastrowid
        row = connection.execute(
            """
            SELECT a.id, a.message, a.created_at, sender.name AS sender_name,
                   recipient.name AS recipient_name, recipient.id AS recipient_id,
                   recipient.team AS recipient_team, recipient.email AS recipient_email,
                   b.slug AS badge_slug, b.name AS badge_name, b.tone AS badge_tone
            FROM appreciations a
            JOIN users sender ON sender.id = a.sender_user_id
            JOIN users recipient ON recipient.id = a.recipient_user_id
            JOIN badges b ON b.id = a.badge_id
            WHERE a.id = ?
            """,
            (record_id,),
        ).fetchone()
    return {
        **dict(row),
        "date": format_date(row["created_at"]),
        "recipient_initials": "".join(
            part[0] for part in row["recipient_name"].split()[:2]
        ).upper(),
    }


@app.get("/api/dashboard")
def dashboard(user: UserProfile = Depends(get_current_user)) -> dict[str, object]:
    now = datetime.now(timezone.utc)
    month_start = int(now.replace(day=1, hour=0, minute=0, second=0, microsecond=0).timestamp())
    with get_connection() as connection:
        if user.role == "hr":
            totals = connection.execute(
                """
                SELECT
                    (SELECT COUNT(*) FROM users WHERE role = 'employee' AND status != 'Pending invite') AS employees,
                    (SELECT COUNT(*) FROM submissions WHERE status = 'In review') AS open_submissions,
                    (SELECT COUNT(*) FROM submissions WHERE status != 'In review' AND responded_at >= ?) AS resolved_this_month,
                    (SELECT COUNT(*) FROM appreciations WHERE created_at >= ?) AS appreciations_this_month,
                    (SELECT COUNT(*) FROM users WHERE role = 'employee' AND status = 'Pending invite') AS pending_invites
                """,
                (month_start, month_start),
            ).fetchone()
            recent = submission_query(connection, limit=5)
            return {"role": user.role, "counts": dict(totals), "recent_submissions": recent}
        totals = connection.execute(
            """
            SELECT
                (SELECT COUNT(*) FROM submissions WHERE user_id = ?) AS submissions,
                (SELECT COUNT(*) FROM appreciations WHERE recipient_user_id = ?) AS appreciations_received,
                (SELECT COUNT(DISTINCT badge_id) FROM appreciations WHERE recipient_user_id = ?) AS badges_earned
            """,
            (user.id, user.id, user.id),
        ).fetchone()
        recent = submission_query(connection, "WHERE s.user_id = ?", (user.id,), 5)
    return {"role": user.role, "counts": dict(totals), "recent_submissions": recent}


@app.get("/api/reports")
def reports(user: UserProfile = Depends(get_current_user)) -> dict[str, object]:
    require_hr(user)
    current = datetime.now(timezone.utc).replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    months = []
    for offset in range(5, -1, -1):
        year = current.year
        month = current.month - offset
        while month <= 0:
            month += 12
            year -= 1
        months.append(f"{year:04d}-{month:02d}")
    start = datetime.strptime(months[0], "%Y-%m").replace(tzinfo=timezone.utc)
    with get_connection() as connection:
        monthly_rows = connection.execute(
            """
            SELECT strftime('%Y-%m', created_at, 'unixepoch') AS month,
                   SUM(CASE WHEN type = 'Feedback' THEN 1 ELSE 0 END) AS feedback_count,
                   SUM(CASE WHEN type != 'Feedback' THEN 1 ELSE 0 END) AS other_count
            FROM submissions WHERE created_at >= ?
            GROUP BY month
            """,
            (int(start.timestamp()),),
        ).fetchall()
        by_month = {row["month"]: dict(row) for row in monthly_rows}
        monthly = [
            {
                "month": month,
                "feedback_count": by_month.get(month, {}).get("feedback_count", 0) or 0,
                "other_count": by_month.get(month, {}).get("other_count", 0) or 0,
            }
            for month in months
        ]
        teams = connection.execute(
            """
            SELECT u.team AS name, COUNT(s.id) AS submissions,
                   COUNT(DISTINCT s.user_id) AS contributors,
                   COUNT(DISTINCT u.id) AS employees
            FROM users u
            LEFT JOIN submissions s ON s.user_id = u.id AND s.created_at >= ?
            WHERE u.role = 'employee' AND u.status = 'Active'
            GROUP BY u.team ORDER BY submissions DESC, u.team
            """,
            (int(start.timestamp()),),
        ).fetchall()
        totals = connection.execute(
            """
            SELECT
                (SELECT COUNT(DISTINCT user_id) FROM submissions WHERE created_at >= ?) AS contributors,
                (SELECT COUNT(*) FROM users WHERE role = 'employee' AND status = 'Active') AS employees,
                (SELECT AVG((responded_at - created_at) / 86400.0)
                    FROM submissions WHERE responded_at IS NOT NULL AND created_at >= ?) AS avg_response_days,
                (SELECT COUNT(*) FROM submissions WHERE status != 'In review' AND created_at >= ?) AS closed,
                (SELECT COUNT(*) FROM submissions WHERE created_at >= ?) AS total,
                (SELECT COUNT(*) FROM appreciations WHERE created_at >= ?) AS appreciations
            """,
            (int(start.timestamp()),) * 5,
        ).fetchone()
    return {
        "months": monthly,
        "teams": [
            {
                "name": row["name"],
                "submissions": row["submissions"],
                "participation_percent": round(
                    100 * row["contributors"] / row["employees"]
                ) if row["employees"] else 0,
            }
            for row in teams
        ],
        "metrics": {
            "people_shared_percent": round(
                100 * totals["contributors"] / totals["employees"]
            ) if totals["employees"] else 0,
            "average_response_days": round(totals["avg_response_days"] or 0, 1),
            "closed_percent": round(
                100 * totals["closed"] / totals["total"]
            ) if totals["total"] else 0,
            "appreciations": totals["appreciations"],
        },
    }
