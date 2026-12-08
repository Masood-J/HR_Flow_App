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
pip install -r backend/requirements.txt
```

Start the API from the repository root:

```bash
python -m uvicorn app.main:app --reload --app-dir backend
```

The frontend is available at [http://localhost:3000](http://localhost:3000), the API at [http://localhost:8000](http://localhost:8000), and its interactive docs at [http://localhost:8000/docs](http://localhost:8000/docs). The `GET /api/health` endpoint checks the SQLite connection. The database is created at `backend/data/app.db` on startup; set `DATABASE_PATH` to use a different file.

## Monorepo layout

```text
frontend/  Next.js app (TypeScript + Tailwind CSS)
backend/   FastAPI app and SQLite connection
```
