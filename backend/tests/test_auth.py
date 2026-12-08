import os
import secrets
import tempfile
import unittest
from unittest.mock import patch

import httpx

from app.auth import hash_password, verify_password
from app.database import get_connection, initialize_database
from app.main import app


TEST_PASSWORD = secrets.token_urlsafe(24)


class PasswordHashTests(unittest.TestCase):
    def test_hash_uses_a_salt_and_verifies_password(self) -> None:
        first_hash = hash_password(TEST_PASSWORD)
        second_hash = hash_password(TEST_PASSWORD)

        self.assertNotEqual(first_hash, second_hash)
        self.assertTrue(verify_password(TEST_PASSWORD, first_hash))
        self.assertFalse(verify_password("incorrect-password", first_hash))
        self.assertFalse(verify_password(TEST_PASSWORD, "not-a-valid-hash"))


class AuthApiTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self) -> None:
        self.temp_dir = tempfile.TemporaryDirectory()
        self.environment = patch.dict(
            os.environ,
            {
                "APP_ENV": "development",
                "DATABASE_PATH": os.path.join(self.temp_dir.name, "peopleflow.db"),
                "PEOPLEFLOW_DEV_SEED_PASSWORD": TEST_PASSWORD,
                "PEOPLEFLOW_COOKIE_SECURE": "false",
            },
        )
        self.environment.start()
        initialize_database()
        self.client = httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app),
            base_url="http://testserver",
        )

    async def asyncTearDown(self) -> None:
        await self.client.aclose()
        self.environment.stop()
        self.temp_dir.cleanup()

    async def login(self, email: str) -> dict[str, object]:
        response = await self.client.post(
            "/api/auth/login",
            json={"email": email, "password": TEST_PASSWORD},
        )
        self.assertEqual(response.status_code, 200)
        return response.json()

    async def test_seeded_accounts_have_roles_and_only_password_hashes_are_stored(self) -> None:
        with get_connection() as connection:
            rows = connection.execute(
                "SELECT email, role, password_hash FROM users ORDER BY email"
            ).fetchall()

        self.assertEqual(len(rows), 4)
        self.assertEqual(
            {row["role"] for row in rows},
            {"hr", "employee"},
        )
        self.assertEqual(len({row["password_hash"] for row in rows}), 4)
        for row in rows:
            self.assertNotEqual(row["password_hash"], TEST_PASSWORD)
            self.assertTrue(verify_password(TEST_PASSWORD, row["password_hash"]))

    async def test_login_returns_the_authenticated_profile_and_uses_http_only_cookie(self) -> None:
        response = await self.client.post(
            "/api/auth/login",
            json={"email": " ALEX@PEOPLEFLOW.LOCAL ", "password": TEST_PASSWORD},
        )
        self.assertEqual(response.status_code, 200)
        profile = response.json()
        cookie = self.client.cookies.get("peopleflow_session")

        self.assertEqual(profile["email"], "alex@peopleflow.local")
        self.assertEqual(profile["role"], "hr")
        self.assertEqual(profile["name"], "Alex Kim")
        self.assertTrue(cookie)
        self.assertIn("HttpOnly", response.headers["set-cookie"])
        current_user = await self.client.get("/api/auth/me")
        self.assertEqual(current_user.json(), profile)
        self.assertEqual(current_user.headers["cache-control"], "no-store")

        with get_connection() as connection:
            stored_token_hash = connection.execute(
                "SELECT token_hash FROM sessions"
            ).fetchone()["token_hash"]
        self.assertNotEqual(stored_token_hash, cookie)

    async def test_employee_login_returns_employee_role(self) -> None:
        profile = await self.login("phoenix@peopleflow.local")

        self.assertEqual(profile["role"], "employee")
        self.assertEqual(profile["title"], "Engineering Lead")
        self.assertEqual(profile["team"], "Engineering")

    async def test_production_cookie_is_secure_by_default(self) -> None:
        with patch.dict(os.environ, {"APP_ENV": "production"}):
            os.environ.pop("PEOPLEFLOW_COOKIE_SECURE", None)
            response = await self.client.post(
                "/api/auth/login",
                json={
                    "email": "alex@peopleflow.local",
                    "password": TEST_PASSWORD,
                },
            )

        self.assertEqual(response.status_code, 200)
        self.assertIn("Secure", response.headers["set-cookie"])

    async def test_invalid_credentials_do_not_create_a_session(self) -> None:
        response = await self.client.post(
            "/api/auth/login",
            json={"email": "unknown@peopleflow.local", "password": TEST_PASSWORD},
        )

        self.assertEqual(response.status_code, 401)
        self.assertEqual(response.json()["detail"], "Invalid email or password")
        wrong_password = await self.client.post(
            "/api/auth/login",
            json={"email": "alex@peopleflow.local", "password": "incorrect-password"},
        )
        self.assertEqual(wrong_password.status_code, 401)
        self.assertEqual(wrong_password.json(), response.json())
        with get_connection() as connection:
            self.assertEqual(
                connection.execute("SELECT COUNT(*) FROM sessions").fetchone()[0],
                0,
            )

    async def test_logout_revokes_the_session(self) -> None:
        await self.login("olivia@peopleflow.local")

        response = await self.client.post("/api/auth/logout")

        self.assertEqual(response.status_code, 200)
        self.assertEqual((await self.client.get("/api/auth/me")).status_code, 401)
        with get_connection() as connection:
            self.assertEqual(
                connection.execute("SELECT COUNT(*) FROM sessions").fetchone()[0],
                0,
            )

    async def test_production_environment_does_not_seed_development_accounts(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            with patch.dict(
                os.environ,
                {
                    "APP_ENV": "production",
                    "DATABASE_PATH": os.path.join(directory, "production.db"),
                    "PEOPLEFLOW_DEV_SEED_PASSWORD": TEST_PASSWORD,
                },
            ):
                initialize_database()
                with get_connection() as connection:
                    count = connection.execute(
                        "SELECT COUNT(*) FROM users"
                    ).fetchone()[0]

        self.assertEqual(count, 0)


if __name__ == "__main__":
    unittest.main()
