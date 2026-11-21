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

The demo official PIN is `1234` (override with `OFFICIAL_PIN`). API docs are at `http://127.0.0.1:8000/docs`.

Implementation notes for the current work session are in [docs/2026-11-21-implementation-log.md](docs/2026-11-21-implementation-log.md).

## Admin module

Open `/admin/login` after starting the frontend. The seeded demo account is `admin` with password `admin123`; the first login is marked for a password change. Admin sessions are bearer tokens held in memory, while admin credentials and the activity log are stored with locked atomic JSON writes in `backend/data/admins.json` and `backend/data/activity_log.json`. Projects, budgets, updates, and concerns use the same repository as the public API, so successful admin changes appear immediately on public pages.

## Data structures

- `LinearSearch` powers project name search and partial matching.
- `FifoQueue` holds newly submitted concerns until an official reviews them.
- `SinglyLinkedList` stores each project's dated progress timeline in chronological order.

## Decisions

- Fictional data uses Barangay Maliwanag and fictional names only.
- The frontend uses CSS instead of a utility framework so the demo remains easy to explain and install offline.
- Leaflet and Recharts are represented by lightweight CSS/SVG visual components in the first implementation, keeping the core mobile experience dependency-light.
- The backend dependency allows any Pydantic v2 release because Python 3.14 requires a compatible prebuilt `pydantic-core` wheel in this environment.

