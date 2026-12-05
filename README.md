# BantayBaryo

Clear information. Stronger participation.

BantayBaryo is a responsive demo PWA for exploring fictional barangay projects, budgets, and community concerns. It uses a Python/FastAPI backend and a strict TypeScript/React frontend. There is intentionally no database: seed JSON is loaded into memory, and demo mutations are persisted atomically to `backend/data/runtime/state.json`.

## Run

Backend (Python 3.11+):
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --reload
```

Frontend (Node 20+):
```powershell
cd frontend
npm install
npm run dev
```

The frontend proxies `/api` requests to `http://127.0.0.1:8000`, so keep the backend on port `8000`. The demo official PIN is `1234` (override with `OFFICIAL_PIN`). API docs are at `http://127.0.0.1:8000/docs`.

Implementation notes for the current work session are in [docs/2026-11-21-implementation-log.md](docs/2026-11-21-implementation-log.md).

## Netlify deployment

Netlify builds the React app from `frontend` and publishes only the generated `frontend/dist` directory. Direct visits to React routes such as `/projects` load the app instead of returning a hosting 404.

This deployment does not run the Python/FastAPI backend. Without a deployed API, features such as project and budget data, concern submissions, and sign-in do not work. Local development still uses the Vite proxy. To use a hosted backend, set `VITE_API_URL` to its `/api` base URL at frontend build time and allow the frontend origin in the API's CORS configuration.

## Admin module

Open `/admin/login` after starting the frontend. The seeded demo account is `admin` with password `admin123`; the first login is marked for a password change. Admin sessions are bearer tokens held in memory, while admin credentials and the activity log are stored with locked atomic JSON writes in `backend/data/admins.json` and `backend/data/activity_log.json`. Projects, budgets, updates, and concerns use the same repository as the public API, so successful admin changes appear immediately on public pages.

## Data structures

- `LinearSearch` powers project name search and partial matching.
- `FifoQueue` holds newly submitted concerns until an official reviews them.
- `SinglyLinkedList` stores each project's dated progress timeline in chronological order.

## Citizen accounts

Citizens can create an account at `/signup` with a nickname, password, and an email ending in `@anibs.sds.ph`, then sign in at `/login`. Passwords are bcrypt-hashed in the gitignored `backend/data/citizens.json`; bearer sessions are held in memory and expire after 24 hours. The email suffix is checked, but the address is not verified by email, so this restriction alone does not prove mailbox ownership or residency. Official accounts remain separate at `/admin/login`.

## Decisions

- Project, budget, and concern records remain fictional demo data; the public site is labeled for Anibongan, Lingig, Surigao del Sur.
- The frontend uses CSS instead of a utility framework so the demo remains easy to explain and install offline.
- Leaflet and Recharts are represented by lightweight CSS/SVG visual components in the first implementation, keeping the core mobile experience dependency-light.
- The backend dependency allows any Pydantic v2 release because Python 3.14 requires a compatible prebuilt `pydantic-core` wheel in this environment.

