# HR_Flow_App

A monorepo with a Next.js, TypeScript, and Tailwind CSS frontend and a FastAPI backend using SQLite.

## Requirements

- Node.js 20.9 or later
- Python 3.10 or later

## Run locally

Install the frontend dependencies from the repository root:

```bash
npm install
```

Start the frontend:

```bash
npm run dev --workspace frontend
```

In another terminal, create a Python virtual environment and install the backend dependencies:

```bash
python -m venv backend/.venv
source backend/.venv/bin/activate
pip install -r backend/requirements-dev.txt
```

Configure the local development seed password before starting the API. Choose a private passphrase of at least 12 characters; do not commit it:

```bash
export APP_ENV=development
export PEOPLEFLOW_DEV_SEED_PASSWORD='choose-a-private-local-passphrase'
python -m uvicorn app.main:app --reload --app-dir backend
```

The frontend is available at [http://localhost:3000](http://localhost:3000), the API at [http://localhost:8000](http://localhost:8000), and its interactive docs at [http://localhost:8000/docs](http://localhost:8000/docs). The `GET /api/health` endpoint checks the SQLite connection. The database is created at `backend/data/app.db` on startup; set `DATABASE_PATH` to use a different file. The frontend uses port `8000` on its current hostname by default. For a different API origin, set `NEXT_PUBLIC_API_URL` and configure the backend's comma-separated `PEOPLEFLOW_CORS_ORIGINS` with exact frontend origins; wildcard origins are rejected when credentialed cookies are enabled.

### Local development accounts

When `APP_ENV=development` and `PEOPLEFLOW_DEV_SEED_PASSWORD` is set, startup seeds these accounts if they do not already exist. Sign in with the email shown and the passphrase you supplied in that environment variable:

| Email | Profile | Role |
|---|---|---|
| `alex@peopleflow.local` | Alex Kim, People Lead | HR |
| `lana@peopleflow.local` | Lana Steiner, People Partner | HR |
| `olivia@peopleflow.local` | Olivia Rhye, Product Designer | Employee |
| `phoenix@peopleflow.local` | Phoenix Baker, Engineering Lead | Employee |

All local seed accounts use that environment-provided passphrase. The app stores only scrypt password hashes and SHA-256 hashes of randomly generated server-side session tokens; the session cookie is HTTP-only and same-site. The cookie is marked `Secure` by default when `APP_ENV=production`. Seed accounts are strictly for local development and are not production-ready credentials. Production startup does not create these accounts; do not expose the development database or passphrase. For HTTPS deployments, set `APP_ENV=production` and configure `NEXT_PUBLIC_API_URL` and an exact `PEOPLEFLOW_CORS_ORIGINS` allowlist.

Authentication and profile endpoints are backed by SQLite. Role-specific screens are gated by the authenticated profile. The dashboard content remains sample frontend data and is not an authenticated or persistent business-data API yet; do not treat it as confidential or use it as a production data store.

Run the focused tests from the repository root:

```bash
PYTHONPATH=backend python -m unittest discover -s backend/tests -v
npm test --workspace frontend
```

## Monorepo layout

```text
frontend/  Next.js app (TypeScript + Tailwind CSS)
backend/   FastAPI app and SQLite connection
```
