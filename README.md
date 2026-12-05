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

## Deploy on Netlify

The root `netlify.toml` tells Netlify to build the Vite app from `frontend` and publish its `dist` directory. The frontend's rewrite rules let browser routes such as `/projects` and `/admin/login` open directly or refresh without returning a 404. They leave `/api` untouched.

This deploy publishes the frontend only. Vite's local `/api` proxy does not run in a deployed site. To use live project data, submissions, or sign-in, the frontend needs a deployed FastAPI backend. Before exposing the backend publicly, replace the default demo credentials and allow the frontend's origin in the backend's CORS configuration. Set `VITE_API_URL` to the backend's public HTTPS API base (including `/api`) before redeploying the frontend.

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

