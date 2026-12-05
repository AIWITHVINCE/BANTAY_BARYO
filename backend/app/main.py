from datetime import date
from uuid import uuid4
from fastapi import Depends, FastAPI, Header, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from app.models.domain import Concern, ConcernCreate, OfficialResponse, ResponseCreate, UpdateCreate
from app.repository import Repository
from app.structures.linear_search import linear_search
from app.citizen_auth import router as citizen_auth_router

app = FastAPI(title="BantayBaryo API", version="1.0.0")
app.add_middleware(CORSMiddleware, allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"], allow_credentials=True, allow_methods=["*"], allow_headers=["*"])
repo = Repository()


def official(x_official_pin: str | None = Header(default=None)) -> None:
    import os
    if x_official_pin != os.getenv("OFFICIAL_PIN", "1234"):
        raise HTTPException(401, "Official PIN required")


@app.get("/api/health")
def health() -> dict[str, str]: return {"status": "ok", "service": "BantayBaryo"}


@app.get("/api/summary")
def summary() -> dict[str, object]:
    projects = [project for project in repo.projects.values() if not project.archived]
    return {"total_projects": len(projects), "by_status": {s: sum(p.status == s for p in projects) for s in ["planned", "ongoing", "delayed", "completed"]}, "total_allocated": sum(p.budget_allocated for p in projects), "total_spent": sum(p.budget_spent for p in projects), "latest_updates": [u for p in projects for u in p.updates][-5:]}


@app.get("/api/projects")
def projects(q: str = "", status: str | None = None, category: str | None = None, min_budget: float | None = None, max_budget: float | None = None, from_date: date | None = Query(default=None, alias="from"), to_date: date | None = Query(default=None, alias="to"), location: str | None = None, sort: str | None = None, page: int = Query(1, ge=1), page_size: int = Query(20, ge=1, le=100)) -> dict[str, object]:
    values = linear_search([project for project in repo.projects.values() if not project.archived], q)
    values = [p for p in values if (not status or p.status == status) and (not category or p.category == category) and (min_budget is None or p.budget_allocated >= min_budget) and (max_budget is None or p.budget_allocated <= max_budget) and (not from_date or p.start_date >= from_date) and (not to_date or p.target_end_date <= to_date) and (not location or location.casefold() in p.purok_or_location_name.casefold())]
    if sort in {"budget", "budget_high_low"}: values.sort(key=lambda p: p.budget_allocated, reverse=True)
    elif sort == "progress": values.sort(key=lambda p: p.updates[-1].percent_complete if p.updates else 0, reverse=True)
    elif sort == "newest": values.sort(key=lambda p: p.start_date, reverse=True)
    start = (page - 1) * page_size
    return {"items": values[start:start + page_size], "total": len(values), "page": page, "page_size": page_size}


@app.get("/api/projects/{project_id}")
def project(project_id: str):
    if project_id not in repo.projects or repo.projects[project_id].archived: raise HTTPException(404, "Project not found")
    return repo.projects[project_id]


@app.post("/api/projects/{project_id}/updates")
def add_update(project_id: str, payload: UpdateCreate, _: None = Depends(official)):
    if project_id not in repo.projects or repo.projects[project_id].archived: raise HTTPException(404, "Project not found")
    return repo.append_update(repo.projects[project_id], payload.note, payload.percent_complete, payload.photo_url, payload.status)


@app.get("/api/budget")
def budget(year: int | None = None, category: str | None = None):
    records = [b for b in repo.budgets.values() if (year is None or b.fiscal_year == year) and (category is None or b.category == category)]
    return {"items": records, "total_allocated": sum(b.allocated for b in records), "total_spent": sum(b.spent for b in records)}


@app.get("/api/budget/{budget_id}")
def budget_detail(budget_id: str):
    if budget_id not in repo.budgets: raise HTTPException(404, "Budget record not found")
    return repo.budgets[budget_id]


@app.get("/api/concerns")
def concerns(type: str | None = None, status: str | None = None, project_id: str | None = None, sort: str | None = None):
    values = [c for c in repo.concerns.values() if (not type or c.type == type) and (not status or c.status == status) and (not project_id or c.related_project_id == project_id)]
    if sort == "supported": values.sort(key=lambda c: c.petition_supporters, reverse=True)
    else: values.sort(key=lambda c: c.submitted_on, reverse=True)
    return {"items": values, "total": len(values)}


@app.post("/api/concerns")
def create_concern(payload: ConcernCreate):
    concern = Concern(id=f"c-{uuid4().hex[:8]}", submitted_on=date.today(), status="queued", queue_position=repo.queues.size() + 1, responses=[], petition_supporters=0, **payload.model_dump())
    return repo.add_concern(concern)


@app.get("/api/concerns/{concern_id}")
def concern(concern_id: str):
    if concern_id not in repo.concerns: raise HTTPException(404, "Concern not found")
    item = repo.concerns[concern_id]
    item.queue_position = list(repo.queues).index(concern_id) + 1 if concern_id in list(repo.queues) else 0
    return item


@app.post("/api/concerns/{concern_id}/respond")
def respond(concern_id: str, payload: ResponseCreate, _: None = Depends(official)):
    if concern_id not in repo.concerns: raise HTTPException(404, "Concern not found")
    item = repo.concerns[concern_id]
    item.responses.append(OfficialResponse(id=f"r-{uuid4().hex[:8]}", date=date.today(), **payload.model_dump()))
    item.status = "responded"
    repo.save()
    return item


@app.post("/api/concerns/{concern_id}/support")
def support(concern_id: str):
    if concern_id not in repo.concerns: raise HTTPException(404, "Concern not found")
    item = repo.concerns[concern_id]
    if item.type != "petition": raise HTTPException(400, "Only petitions can receive support")
    item.petition_supporters += 1; repo.save(); return item


@app.get("/api/review/queue")
def review_queue(_: None = Depends(official)):
    return {"items": [repo.concerns[i] for i in repo.queues]}


@app.post("/api/review/next")
def review_next(_: None = Depends(official)):
    item = repo.next_review()
    if item is None: raise HTTPException(404, "Review queue is empty")
    return item


@app.get("/api/search")
def search(q: str = ""):
    projects_result = linear_search([project for project in repo.projects.values() if not project.archived], q)
    concerns_result = [c for c in repo.concerns.values() if q.casefold() in f"{c.title} {c.message}".casefold()]
    budget_result = [b for b in repo.budgets.values() if q.casefold() in b.category.casefold()]
    return {"projects": projects_result, "concerns": concerns_result, "budget": budget_result}


@app.post("/api/admin/reset")
def reset(_: None = Depends(official)):
    repo.reset(); return {"status": "reset"}


from app.admin_router import router as admin_router
app.include_router(admin_router)
app.include_router(citizen_auth_router)

