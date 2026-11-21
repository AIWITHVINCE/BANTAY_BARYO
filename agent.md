

You are building **BantayBaryo**, a community-based mobile-web platform that lets residents of a barangay see what their barangay spends on and what its public projects are doing. Read this whole file before writing code, then follow the build order in section 12.

Tagline: **"Clear information. Stronger participation."**

Name: "bantay" (to watch over) + "baryo" (neighborhood).

---

## 1. The problem we are solving

The problem is **access, understanding, and community follow-up**. It is NOT that barangays hide things. Never write copy, UI text, or code comments that accuse barangays of corruption or secrecy.

1. **Information is scattered.** Budget documents, project details, schedules, and updates live on paper boards, Facebook posts, and announcements.
2. **Progress is unclear.** A resident can't tell if a project is planned, ongoing, delayed, or completed.
3. **Feedback is fragmented.** Questions, suggestions, and complaints have no single place with a status and an official response.

Core need: one clear, central way to view public project information and follow up on community concerns.

## 2. The four core features

1. **Budget transparency**: budget records, allocations, and supporting documents.
2. **Project monitoring**: each project shows location, schedule, budget, status, and dated progress updates.
3. **Citizen engagement**: residents send suggestions, problem reports, questions, and petitions.
4. **Response tracking**: residents follow the status of their concern and read official responses.

Required cross-cutting features: **search** and **filtering** (details in section 7).

## 3. Hard constraints (do not violate)

| Constraint | Rule |
|---|---|
| Backend language | **Python** only |
| Frontend language | **TypeScript** (primary) and JavaScript (config/tooling only) |
| Database | **NONE.** No SQL, SQLite, MongoDB, Redis, or ORM. See section 5. |
| Platforms | **Cross-platform: mobile and web** from one codebase (responsive PWA) |
| Data | All sample data is **fictional**. Label it as demo data in the UI footer. |
| Scope | Do not add features outside this file without asking. |

## 4. Recommended stack

Use these unless something fails to install, then pick the nearest equivalent and note it in `README.md`.

**Backend (Python 3.11+)**
- FastAPI + Uvicorn (REST API, auto docs at `/docs`)
- Pydantic v2 for models and validation
- pytest + httpx for tests
- No database libraries

**Frontend (TypeScript)**
- React + Vite + TypeScript (strict mode on)
- React Router for navigation
- TanStack Query for API calls and caching
- Tailwind CSS for styling
- Framer Motion for animation
- Leaflet (react-leaflet) for the project map
- Recharts for budget charts
- vite-plugin-pwa so it installs on phones and works as a web app

One responsive React codebase covers both mobile and web. Design **mobile-first**, then scale up to desktop.

## 5. No-database data layer

Data is kept in memory while the server runs, loaded from JSON seed files.

- `backend/data/seed/*.json`: projects, budget, concerns, officials, documents (fictional demo data).
- On startup, load the JSON into in-memory Python structures.
- Mutations (new concern, new update, new response) change the in-memory data and are **written back to a JSON file** (`backend/data/runtime/state.json`) so a restart keeps them. Use an atomic write (write temp file, then rename) and a lock.
- Wrap all of this in a `repository` module so the rest of the code never touches files directly.
- Add `POST /api/admin/reset` (demo only) that reloads seed data.

### The three required data structures

These come from the project deck. Implement them by hand in `backend/app/structures/` (do not replace them with library shortcuts), and actually use them in the real flow.

1. **Linear search** (`linear_search.py`)
   - Used for finding a project by name, for example "Drainage Construction".
   - Walk the list, case-insensitive, match on name (then optionally on location and description). Return all matches in order.
   - Search must also work for partial text and ignore extra spaces.

2. **Queue, FIFO** (`queue.py`)
   - Holds citizen concerns **waiting for review**.
   - `enqueue(concern)` when a resident submits; `dequeue()` when an official starts review; `peek()`, `size()`, `is_empty()`.
   - Oldest concern is reviewed first. Show queue position to the resident ("You are #3 in line for review").

3. **Singly linked list** (`linked_list.py`)
   - Each project's **chain of dated progress updates**.
   - `append(update)`, iterate in order, `to_list()`, `length()`. Newest update is the tail.
   - The project timeline in the UI is rendered from this list.

Write unit tests for each structure.

## 6. Domain model

Define these as Pydantic models (backend) and matching TypeScript interfaces (frontend, in `frontend/src/types/`). Keep them in sync.

```
Project
  id, name, description, category, purok_or_location_name,
  latitude, longitude,
  budget_allocated, budget_spent,
  start_date, target_end_date,
  status: "planned" | "ongoing" | "delayed" | "completed",
  updates: linked list of ProgressUpdate   (serialized as an array, oldest to newest)
  documents: DocumentRef[]

ProgressUpdate
  id, date, note, percent_complete (0-100), photo_url (optional), posted_by

BudgetRecord
  id, fiscal_year, category, allocated, spent, description, documents: DocumentRef[]

DocumentRef
  id, title, type ("pdf" | "image" | "other"), url, uploaded_on

Concern
  id, type: "suggestion" | "problem_report" | "question" | "petition",
  title, message, related_project_id (optional),
  submitted_by_name (optional, can be anonymous), submitted_on,
  status: "queued" | "under_review" | "responded" | "resolved" | "closed",
  queue_position (computed),
  responses: OfficialResponse[]
  petition_supporters (int, petitions only)

OfficialResponse
  id, date, message, responder_name, responder_role
```

Categories for projects: Infrastructure, Drainage, Health, Education, Peace and Order, Livelihood, Environment, Sports and Youth.

## 7. Search and filtering (required)

### Search
- One global search bar, always reachable (top bar on web, sticky on mobile).
- Searches **projects** by name using the linear search structure; also offers matches in concerns and budget categories.
- Debounce input (300 ms). Highlight the matched text in results.
- Empty state with a friendly message and suggestions when nothing matches.
- Recent searches remembered in `localStorage`.

### Filtering
Provide filter chips and a filter sheet (bottom sheet on mobile, side panel on web).

- **Projects:** status, category, budget range, date range, location/purok, sort (newest, budget high-low, progress).
- **Concerns:** type, status, related project, sort (newest, most supported).
- **Budget:** fiscal year, category.
- Filters combine (AND logic) and can be cleared with one tap.
- Show an active-filter count badge and a result count ("12 projects").
- Keep filter and search state **in the URL query string** so links are shareable and the back button works.

### API
`GET /api/projects?q=&status=&category=&min_budget=&max_budget=&from=&to=&sort=&page=&page_size=`
`GET /api/concerns?type=&status=&project_id=&sort=`
`GET /api/budget?year=&category=`
`GET /api/search?q=`

Do the filtering in Python over the in-memory lists. Keep search (linear) and filters as separate composable steps.

## 8. API surface (minimum)

```
GET    /api/health
GET    /api/summary                       dashboard totals (counts by status, total allocated/spent)
GET    /api/projects                      list + search + filters
GET    /api/projects/{id}                 detail incl. update timeline
POST   /api/projects/{id}/updates         official posts a progress update (appends to linked list)
GET    /api/budget                        records + totals
GET    /api/budget/{id}
GET    /api/concerns                      list + filters
POST   /api/concerns                      resident submits (enqueued)
GET    /api/concerns/{id}                 status + responses + queue position
POST   /api/concerns/{id}/respond         official responds
POST   /api/concerns/{id}/support         petition support (+1, once per device via localStorage flag)
POST   /api/review/next                   official dequeues next concern (FIFO)
GET    /api/review/queue                  view queue
GET    /api/search
POST   /api/admin/reset                   demo reset
```

Validate input with Pydantic, return clear error messages, enable CORS for the frontend dev origin, and keep every response typed.

**Auth:** keep it simple because there is no database. Two roles, **Resident** (default, no login) and **Official** (demo PIN or token from an env var, `OFFICIAL_PIN`). Official-only endpoints check the token. Do not store real personal data. Do not collect real addresses or phone numbers.

## 9. Frontend: screens and interactive design

You are acting as a **senior frontend developer**. The UI must feel alive, not like a plain table of data. It must still be fast, readable, and accessible.

### Screens
1. **Home / Dashboard**: tagline, animated count-up stats (total projects, ongoing, delayed, budget spent vs allocated), quick-search bar, status quick filters, "Latest updates" feed.
2. **Projects**: toggle between **card grid**, **list**, and **map** views. Cards show a status badge, progress ring, budget bar, and category icon.
3. **Project detail**: hero header, **vertical animated timeline** of updates (from the linked list), budget used vs allocated bar, location mini-map, documents list, "Report a problem about this project" button.
4. **Budget**: animated donut chart by category, bar chart by year, expandable rows with supporting documents, filter by year/category.
5. **Concerns / Community board**: list with type icons and status pills, filters, petition support button.
6. **Submit a concern**: friendly multi-step form (type, details, optional project link, optional anonymous toggle, review, submit). Success screen shows the queue position.
7. **Concern tracker**: stepper showing `Queued → Under review → Responded → Resolved`, with the official responses shown as a conversation thread.
8. **Official panel** (PIN protected): review queue (next in line highlighted), respond to concern, post progress update, update project status.
9. **About**: what BantayBaryo is, the three problems, the four features. Uses the careful framing from section 1.

### Interaction and motion checklist
- Page transitions and staggered list entrance (Framer Motion).
- Animated number count-up and chart draw-in on first view.
- Progress rings and bars that animate to their value.
- Status badges with consistent color AND icon AND text (never color alone). Suggested: planned = blue, ongoing = amber, delayed = red, completed = green.
- Skeleton loaders instead of spinners.
- Filter chips that animate in and out; bottom sheet with drag-to-close on mobile.
- Map markers colored by status; clicking a marker opens a preview card, tapping the card opens the detail page.
- Haptic-style micro-feedback: button press scale, toast confirmations, subtle success animation after submitting.
- Pull-to-refresh feel on mobile lists (visual only is fine).
- Dark mode toggle (respect `prefers-color-scheme`) and a language toggle placeholder (English / Filipino, with at least the main labels translated via a simple i18n dictionary).
- Respect `prefers-reduced-motion`: disable heavy animation when set.

### Layout
- **Mobile (under 768 px):** bottom tab bar (Home, Projects, Budget, Concerns, More), sticky search, bottom sheets for filters.
- **Web (768 px and up):** left sidebar or top nav, two-column layouts, side filter panel.
- Touch targets at least 44 px. Test at 360 px, 768 px, and 1280 px widths.

### Visual direction
Warm, community-friendly, trustworthy. Use a distinctive but calm palette (for example deep teal with a warm sand and a bright accent), a rounded friendly heading font plus a clean readable body font, generous spacing, and simple local-flavored iconography. Avoid generic "admin dashboard" looks. Keep contrast at WCAG AA or better.

### Frontend structure
```
frontend/
  src/
    components/   ui/ (Button, Badge, Chip, Sheet, Skeleton, Toast), charts/, map/, timeline/
    pages/        Home, Projects, ProjectDetail, Budget, Concerns, ConcernDetail, SubmitConcern, Official, About
    hooks/        useDebounce, useFilters (URL synced), useCountUp, useRecentSearches
    api/          client.ts (typed fetch), endpoints.ts
    types/        domain.ts
    i18n/         en.ts, fil.ts
    styles/
```
Use TypeScript strict mode, no `any`, small reusable components, and one source of truth for status colors and labels.

## 10. Backend structure

```
backend/
  app/
    main.py              FastAPI app, CORS, routers
    config.py            env vars (OFFICIAL_PIN, CORS origins, data paths)
    models/              Pydantic models
    structures/          linear_search.py, queue.py, linked_list.py
    repository.py        in-memory store + JSON load/save (atomic, locked)
    services/            projects.py, concerns.py, budget.py, search.py
    routers/             projects.py, concerns.py, budget.py, review.py, search.py, admin.py
  data/
    seed/                projects.json, budget.json, concerns.json, documents.json
    runtime/             state.json (gitignored)
  tests/
  requirements.txt
```
Keep routers thin, put logic in services, keep the three data structures pure and independently testable.

## 11. Seed data requirements

Create realistic **fictional** demo data (a made-up barangay, for example "Barangay Maliwanag"):
- 14 to 18 projects across all categories and all four statuses, including one named exactly **"Drainage Construction"** (used for the search demo), each with 2 to 6 dated updates and coordinates near one central point.
- Budget records for at least 2 fiscal years across several categories.
- 10 to 15 concerns covering all four types and all statuses; keep a few in the queue.
- Document references can point to placeholder PDF/image files under `frontend/public/samples/`.
- Never use real people's names, real officials, or real contact details.

## 12. Build order (follow this sequence)

1. Scaffold `backend/` and `frontend/`, add `README.md` with run steps, add `.gitignore`.
2. Implement and test the three data structures.
3. Define models and seed data; build the repository with JSON load/save.
4. Build the API (projects, budget, concerns, review, search) with filters; write API tests.
5. Frontend foundation: routing, layout (mobile and web), theme tokens, typed API client, status component.
6. Build Home, Projects (grid/list/map), Project detail with timeline.
7. Build search and filters (URL-synced, bottom sheet / side panel).
8. Build Budget page with charts.
9. Build Concerns board, Submit flow, and Tracker.
10. Build Official panel (PIN, review queue, respond, post update).
11. Polish: animations, skeletons, dark mode, i18n basics, reduced-motion, PWA install.
12. Accessibility and responsive pass at 360, 768, and 1280 px.
13. Final check against the Definition of Done below.

After each step, run the app or tests, fix what breaks, and only then continue.

## 13. Definition of done

- [ ] Backend starts with `uvicorn app.main:app --reload`; `/docs` lists all endpoints.
- [ ] Frontend starts with `npm run dev` and talks to the backend.
- [ ] No database or ORM anywhere in the code or dependencies.
- [ ] Searching "Drainage Construction" (and a partial like "drain") returns the project via the hand-written linear search.
- [ ] Submitting a concern enqueues it; the official panel dequeues in FIFO order; the resident sees status and queue position update.
- [ ] A project's timeline is built from the linked list and shows updates oldest to newest.
- [ ] Filters for status, category, budget, date, and sort work and combine; state lives in the URL.
- [ ] All four core features and both required features (search, filtering) are usable on a 360 px phone screen and a 1280 px desktop screen.
- [ ] The UI has real motion and interaction (section 9 checklist), plus dark mode and reduced-motion support.
- [ ] Backend tests and structure unit tests pass; TypeScript builds with zero type errors.
- [ ] `README.md` explains setup, folder layout, the no-database design, and the demo official PIN.

## 14. Working rules for you, the agent

- Ask before changing the stack, adding a database, or adding features not listed here.
- Prefer simple, readable code over clever code; this is a student project and the team must be able to explain it during defense.
- Comment the three data structures well, and explain in the README where each one is used and why.
- Keep commits small and messages clear.
- If something here is ambiguous, choose the simplest option that meets the constraints, and note the decision in `README.md` under "Decisions".




---

## ADMIN PAGE MODULE 

### Goal
Build a protected Admin Page for BantayBaryo where barangay officials can **post new projects**, **edit existing projects**, **post progress updates** (with photos), **manage the budget entries**, and **review citizen concerns**. Everything the admin changes must appear immediately on the public pages (budget transparency, project monitoring, response tracking).

### Constraints (keep consistent with the rest of the project)
- Python backend, TypeScript/JavaScript frontend, **NO database**. Persist data in JSON files under `backend/data/` (`projects.json`, `updates.json`, `budget.json`, `concerns.json`, `admins.json`, `activity_log.json`) and uploaded images under `backend/uploads/`.
- Use a file lock plus atomic write (write to temp file, then rename) so two saves never corrupt a JSON file.
- Reuse the required data structures from the defense deck:
  - **Linear search** for finding projects by name (e.g. "Drainage Construction") in the admin project list.
  - **Linked list** for each project's progress updates (newest update appended; timeline is read by traversing the list). Serialize to/from JSON.
  - **Queue (FIFO)** for citizen concerns awaiting review; the admin processes the front of the queue first.
- Keep the same senior-frontend, interactive, non-boring UI style as the public site. The admin page must be responsive (mobile and web).

### Pages / routes
| Route | Purpose |
|---|---|
| `/admin/login` | Admin login |
| `/admin` | Dashboard overview |
| `/admin/projects` | List, search, filter, create, edit, delete projects |
| `/admin/projects/new` | Create project form |
| `/admin/projects/:id` | Edit project + manage its updates timeline |
| `/admin/budget` | Add/edit budget allocations and expenses |
| `/admin/concerns` | Review citizen concerns (queue) and reply/resolve |
| `/admin/activity` | Activity log (who changed what, when) |

### 1. Authentication and security
- Login with username and password. Store passwords **hashed** (bcrypt or argon2) in `admins.json`; never plain text.
- Issue a session token (JWT or signed cookie) with expiry; all `/api/admin/*` endpoints must verify it. Public endpoints stay read-only.
- Roles: `admin` (full access) and `staff` (can post updates, cannot delete projects or manage admins). Seed one default admin on first run and force a password change.
- Validate and sanitize all input on the backend; limit image uploads to jpg/png/webp, max 5 MB, rename files to random names.
- Add basic rate limiting on login (e.g. 5 failed attempts then a short lockout).
- Log every create/edit/delete in `activity_log.json` (admin, action, target, timestamp).

### 2. Dashboard (`/admin`)
- Stat cards: total projects, ongoing, completed, delayed, pending concerns, total budget vs. total spent.
- "Needs attention" list: projects with no update in 30+ days, concerns waiting longest.
- Recent activity feed and quick buttons: **+ New Project**, **+ Post Update**, **Review Next Concern**.
- One small chart for budget used per category and one for project status counts.

### 3. Project management (`/admin/projects`)
**Project fields:** name, description, category (e.g. infrastructure, health, education, livelihood), location/purok, budget allocated, fund source, contractor/implementer, start date, target end date, status (`planned`, `ongoing`, `completed`, `delayed`, `cancelled`), cover photo, and `ghost_flag_status` (`verified`, `under_review`, `flagged`).

**Features:**
- Table/card view with **search by project name (linear search)** and filters by status, category, date range; sorting by date and budget.
- Create, edit, and delete (soft delete / archive first, confirm dialog before permanent delete).
- Form validation with inline errors (required fields, budget must be a positive number, end date not before start date).
- Unsaved-changes warning and success/error toasts.

### 4. Posting project updates (`/admin/projects/:id`)
- "Post Update" form: title, description, percent complete (0-100, cannot go lower than the previous update unless the admin confirms a correction), amount spent so far, date, and 1-5 photos (with captions).
- Each update is appended to the project's **linked list**; the page shows the timeline in order with edit and delete for the latest update.
- Auto-set the project status from progress (100% = `completed`) but let the admin override.
- Updating progress or spending must update the public project page and budget totals right away.
- Evidence requirement: completed projects should require at least one photo, so residents can verify it is not a ghost project.

### 5. Budget management (`/admin/budget`)
- Add yearly budget allocations by category and record expenses linked to a project.
- Show allocated vs. spent vs. remaining per category; warn when spending exceeds the allocation.
- Export the budget table to CSV for printing or reporting.

### 6. Citizen concerns and responses (`/admin/concerns`)
- Show pending concerns in **queue order (FIFO)**; "Process Next" opens the oldest one.
- Admin can set status (`received`, `under_review`, `resolved`, `rejected`), write a public response, and link a concern to a project (for example a ghost-project report).
- Resolved concerns move out of the queue to a history list that residents can see on the response-tracking page.

### Backend API (all under `/api/admin`, token required)
```
POST   /auth/login            POST   /auth/logout
GET    /dashboard
GET    /projects?search=&status=&category=
POST   /projects              PUT    /projects/{id}        DELETE /projects/{id}
POST   /projects/{id}/updates PUT    /projects/{id}/updates/{update_id}
DELETE /projects/{id}/updates/{update_id}
POST   /uploads               (image upload, returns file URL)
GET    /budget                POST   /budget                PUT /budget/{id}
GET    /concerns/queue        POST   /concerns/next/process PUT /concerns/{id}
GET    /activity
```
Public read-only endpoints (`GET /api/projects`, `/api/budget`, `/api/concerns`) must read the same JSON files so changes show up instantly.

### Suggested file structure
```
backend/
  admin/ routes.py  auth.py  storage.py (locked JSON read/write)
  structures/ linked_list.py  queue.py  search.py
  data/ projects.json updates.json budget.json concerns.json admins.json activity_log.json
  uploads/
frontend/
  src/admin/ pages/  components/  api/  hooks/  types/
```

### UI/UX requirements
- Sidebar navigation (collapsible on mobile), top bar with admin name and logout.
- Smooth transitions, skeleton loaders, empty states with helpful text, confirmation modals for destructive actions, and toasts for feedback.
- Light/dark mode consistent with the public site; accessible forms (labels, keyboard navigation, visible focus).

### Definition of done
1. Admin can log in, and `/admin/*` is inaccessible without a valid session.
2. Admin can create, edit, search, filter, and archive projects.
3. Admin can post progress updates with photos, and the timeline (linked list) displays correctly on both admin and public pages.
4. Budget and concern changes reflect on the public pages immediately.
5. No data loss or corruption after repeated saves (locked, atomic JSON writes).
6. All forms validate, all actions are logged, and the UI works on mobile and desktop.
7. Include a short README section explaining the default admin account and how to run the admin module.

### Build order for the agent
1. Storage layer (locked JSON) and data structures (linked list, queue, linear search) with tests.
2. Auth and role middleware.
3. Projects and updates API, then the matching admin UI.
4. Budget module.
5. Concerns queue module.
6. Dashboard and activity log.
7. Polish: validation, toasts, loading/empty states, responsive checks, README.