import os
import secrets
import sqlite3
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

    async def test_existing_auth_database_is_upgraded_with_business_tables(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            path = os.path.join(directory, "legacy.db")
            with patch.dict(
                os.environ,
                {
                    "APP_ENV": "production",
                    "DATABASE_PATH": path,
                    "PEOPLEFLOW_DEV_SEED_PASSWORD": TEST_PASSWORD,
                },
            ):
                with sqlite3.connect(path) as connection:
                    connection.executescript(
                        """
                        CREATE TABLE users (
                            id INTEGER PRIMARY KEY,
                            email TEXT NOT NULL UNIQUE COLLATE NOCASE,
                            name TEXT NOT NULL,
                            role TEXT NOT NULL CHECK (role IN ('hr', 'employee')),
                            title TEXT NOT NULL,
                            team TEXT NOT NULL,
                            password_hash TEXT NOT NULL
                        );
                        CREATE TABLE sessions (
                            token_hash TEXT PRIMARY KEY,
                            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                            created_at INTEGER NOT NULL,
                            expires_at INTEGER NOT NULL
                        );
                        """
                    )
                initialize_database()
                with sqlite3.connect(path) as connection:
                    user_columns = {
                        row[1] for row in connection.execute("PRAGMA table_info(users)")
                    }
                    tables = {
                        row[0]
                        for row in connection.execute(
                            "SELECT name FROM sqlite_master WHERE type = 'table'"
                        )
                    }

        self.assertTrue({"status", "bio", "joined_at"} <= user_columns)
        self.assertTrue({"submissions", "badges", "appreciations"} <= tables)

    async def test_seeded_business_records_are_idempotent_and_linked_to_profiles(self) -> None:
        with get_connection() as connection:
            initial_submissions = connection.execute(
                "SELECT COUNT(*) FROM submissions"
            ).fetchone()[0]
            initial_appreciations = connection.execute(
                "SELECT COUNT(*) FROM appreciations"
            ).fetchone()[0]

        initialize_database()

        with get_connection() as connection:
            self.assertEqual(
                connection.execute("SELECT COUNT(*) FROM submissions").fetchone()[0],
                initial_submissions,
            )
            self.assertEqual(
                connection.execute("SELECT COUNT(*) FROM appreciations").fetchone()[0],
                initial_appreciations,
            )
            self.assertEqual(
                connection.execute(
                    """
                    SELECT COUNT(*) FROM submissions s
                    JOIN users u ON u.id = s.user_id
                    WHERE u.role = 'employee'
                    """
                ).fetchone()[0],
                3,
            )

    async def test_employee_only_lists_and_reads_owned_submissions(self) -> None:
        await self.login("olivia@peopleflow.local")
        own_records = await self.client.get("/api/submissions")
        hr_only = await self.client.get("/api/employees")
        reports = await self.client.get("/api/reports")
        self.assertEqual(own_records.status_code, 200)
        self.assertEqual(
            {item["id"] for item in own_records.json()["submissions"]},
            {"PF-2408", "PF-2210"},
        )
        self.assertEqual(hr_only.status_code, 403)
        self.assertEqual(reports.status_code, 403)

        await self.login("phoenix@peopleflow.local")
        other_record = await self.client.get("/api/submissions/1")
        self.assertEqual(other_record.status_code, 404)

    async def test_employee_can_edit_only_own_open_submission_but_not_its_response(self) -> None:
        await self.login("olivia@peopleflow.local")
        with get_connection() as connection:
            own_id = connection.execute(
                "SELECT id FROM submissions WHERE reference = 'PF-2408'"
            ).fetchone()["id"]
            other_id = connection.execute(
                "SELECT id FROM submissions WHERE reference = 'PF-2391'"
            ).fetchone()["id"]

        updated = await self.client.patch(
            f"/api/submissions/{own_id}",
            json={"title": "Flexible work hours"},
        )
        forbidden_response = await self.client.patch(
            f"/api/submissions/{own_id}",
            json={"response": "A reply", "status": "Resolved"},
        )
        hidden_update = await self.client.patch(
            f"/api/submissions/{other_id}",
            json={"title": "Attempt to edit another employee record"},
        )

        self.assertEqual(updated.status_code, 200)
        self.assertEqual(updated.json()["title"], "Flexible work hours")
        self.assertEqual(forbidden_response.status_code, 403)
        self.assertEqual(hidden_update.status_code, 404)

    async def test_hr_response_and_status_changes_are_visible_to_employee(self) -> None:
        with get_connection() as connection:
            submission_id = connection.execute(
                "SELECT id FROM submissions WHERE reference = 'PF-2408'"
            ).fetchone()["id"]
        await self.login("alex@peopleflow.local")

        response = await self.client.patch(
            f"/api/submissions/{submission_id}",
            json={"response": "We will review this with the team.", "status": "Action taken"},
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["status"], "Action taken")
        self.assertEqual(response.json()["response"], "We will review this with the team.")

        await self.login("olivia@peopleflow.local")
        own_records = await self.client.get("/api/submissions")
        record = next(
            item for item in own_records.json()["submissions"] if item["id"] == "PF-2408"
        )
        self.assertEqual(record["status"], "Action taken")
        self.assertEqual(record["response"], "We will review this with the team.")

    async def test_dashboard_and_reports_aggregate_persisted_records(self) -> None:
        await self.login("alex@peopleflow.local")

        dashboard = await self.client.get("/api/dashboard")
        report = await self.client.get("/api/reports")

        self.assertEqual(dashboard.status_code, 200)
        self.assertEqual(dashboard.json()["counts"]["employees"], 2)
        self.assertEqual(dashboard.json()["counts"]["open_submissions"], 1)
        self.assertEqual(report.status_code, 200)
        self.assertEqual(len(report.json()["months"]), 6)
        self.assertEqual(report.json()["metrics"]["appreciations"], 4)

    async def test_new_feedback_and_profile_changes_persist_after_database_reinitialize(self) -> None:
        await self.login("olivia@peopleflow.local")
        created = await self.client.post(
            "/api/submissions",
            json={
                "type": "Feedback",
                "title": "A better meeting rhythm",
                "summary": "Could we try a shorter weekly team meeting?",
            },
        )
        profile = await self.client.patch(
            "/api/profile",
            json={"name": "Olivia R.", "bio": "Designing thoughtful products."},
        )
        self.assertEqual(created.status_code, 201)
        self.assertEqual(profile.status_code, 200)
        self.assertEqual(profile.json()["name"], "Olivia R.")

        initialize_database()
        persisted = await self.client.get(f"/api/submissions/{created.json()['record_id']}")
        restored_profile = await self.client.get("/api/profile")
        self.assertEqual(persisted.status_code, 200)
        self.assertEqual(persisted.json()["title"], "A better meeting rhythm")
        self.assertEqual(restored_profile.json()["bio"], "Designing thoughtful products.")

    async def test_appreciation_creation_is_role_scoped_and_persistent(self) -> None:
        await self.login("alex@peopleflow.local")
        badges = await self.client.get("/api/badges")
        created = await self.client.post(
            "/api/appreciations",
            json={
                "recipient_email": "phoenix@peopleflow.local",
                "badge_slug": "kind-spirit",
                "message": "Thanks for helping the team.",
            },
        )
        self.assertEqual(badges.status_code, 200)
        self.assertEqual(created.status_code, 201)
        self.assertEqual(created.json()["recipient_name"], "Phoenix Baker")

        await self.login("olivia@peopleflow.local")
        visible = await self.client.get("/api/appreciations")
        self.assertFalse(
            any(
                item["sender_name"] == "Alex Kim"
                and item["recipient_name"] == "Phoenix Baker"
                and item["message"] == "Thanks for helping the team."
                for item in visible.json()["appreciations"]
            )
        )

        await self.login("phoenix@peopleflow.local")
        recipient_records = await self.client.get("/api/appreciations")
        self.assertTrue(
            any(
                item["message"] == "Thanks for helping the team."
                for item in recipient_records.json()["appreciations"]
            )
        )

    async def test_employee_appreciation_submission_creates_submission_and_award_together(self) -> None:
        await self.login("olivia@peopleflow.local")
        response = await self.client.post(
            "/api/submissions",
            json={
                "type": "Appreciation",
                "title": "Thanks for the thoughtful review",
                "summary": "Your careful feedback made the launch much better.",
                "recipient_email": "phoenix@peopleflow.local",
                "badge_slug": "idea-person",
            },
        )
        self.assertEqual(response.status_code, 201)
        with get_connection() as connection:
            submission = connection.execute(
                "SELECT type FROM submissions WHERE id = ?",
                (response.json()["record_id"],),
            ).fetchone()
            award = connection.execute(
                """
                SELECT a.message FROM appreciations a
                JOIN users sender ON sender.id = a.sender_user_id
                JOIN users recipient ON recipient.id = a.recipient_user_id
                WHERE sender.email = 'olivia@peopleflow.local'
                  AND recipient.email = 'phoenix@peopleflow.local'
                  AND a.message = ?
                """,
                ("Your careful feedback made the launch much better.",),
            ).fetchone()
        self.assertEqual(submission["type"], "Appreciation")
        self.assertIsNotNone(award)

    async def test_hr_invites_create_pending_profiles_without_authenticatable_credentials(self) -> None:
        await self.login("alex@peopleflow.local")
        created = await self.client.post(
            "/api/employees",
            json={
                "name": "Jamie Rivera",
                "email": "Jamie@PeopleFlow.local",
                "title": "Product Manager",
                "team": "Product",
            },
        )
        self.assertEqual(created.status_code, 201)
        self.assertEqual(created.json()["status"], "Pending invite")

        login = await self.client.post(
            "/api/auth/login",
            json={"email": "jamie@peopleflow.local", "password": TEST_PASSWORD},
        )
        self.assertEqual(login.status_code, 401)


if __name__ == "__main__":
    unittest.main()
