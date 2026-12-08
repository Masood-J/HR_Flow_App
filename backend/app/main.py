from contextlib import asynccontextmanager
import os
import time
import sqlite3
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
    )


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
        if row is None or not password_matches:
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
