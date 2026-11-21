from datetime import date, datetime, timedelta, timezone
import secrets
from pathlib import Path
from typing import Literal

import bcrypt
from fastapi import APIRouter, Depends, File, Header, HTTPException, UploadFile
from pydantic import BaseModel, Field

from app.admin_storage import ACTIVITY, ADMINS, log_activity, read, write
from app.main import repo
from app.models.domain import BudgetRecord, Concern, Project, ProgressUpdate, UpdateCreate
from app.structures.linear_search import linear_search

router = APIRouter(prefix="/api/admin", tags=["admin"])
sessions: dict[str, tuple[str, str, datetime]] = {}


class LoginPayload(BaseModel):
    username: str
    password: str


class PasswordPayload(BaseModel):
    current_password: str
    new_password: str = Field(min_length=8, max_length=128)


class AdminUpdatePayload(BaseModel):
    note: str = Field(min_length=3, max_length=1000)
    percent_complete: int = Field(ge=0, le=100)
    amount_spent: float | None = Field(default=None, ge=0)
    update_date: date | None = None
    photo_urls: list[str] = Field(default_factory=list, max_length=5)


class ConcernAdminPayload(BaseModel):
    status: Literal["queued", "under_review", "responded", "resolved", "closed"] | None = None
    message: str | None = Field(default=None, min_length=3, max_length=2000)
    responder_name: str = "Demo Official"
    responder_role: str = "Barangay Information Officer"


def _admins() -> list[dict[str, str | bool]]:
    value = read(ADMINS, [])
    assert isinstance(value, list)
    if not value:
        value = [{"username": "admin", "password_hash": bcrypt.hashpw(b"admin123", bcrypt.gensalt()).decode(), "role": "admin", "must_change_password": True}]
        write(ADMINS, value)
    return value


def current_admin(authorization: str | None = Header(default=None)) -> dict[str, str]:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(401, "Admin login required")
    session = sessions.get(authorization[7:])
    if session is None or session[2] < datetime.now(timezone.utc):
        raise HTTPException(401, "Session expired")
    return {"username": session[0], "role": session[1]}


@router.post("/auth/login")
def login(payload: LoginPayload) -> dict[str, object]:
    for admin in _admins():
        if admin.get("username") == payload.username and bcrypt.checkpw(payload.password.encode(), str(admin["password_hash"]).encode()):
            token = secrets.token_urlsafe(32)
            sessions[token] = (payload.username, str(admin.get("role", "staff")), datetime.now(timezone.utc) + timedelta(hours=8))
            return {"token": token, "username": payload.username, "role": admin.get("role", "staff"), "must_change_password": bool(admin.get("must_change_password", False))}
    raise HTTPException(401, "Invalid username or password")


@router.post("/auth/logout")
def logout(admin: dict[str, str] = Depends(current_admin), authorization: str | None = Header(default=None)) -> dict[str, str]:
    if authorization:
        sessions.pop(authorization[7:], None)
    return {"status": "logged_out", "username": admin["username"]}


@router.post("/auth/change-password")
def change_password(payload: PasswordPayload, admin: dict[str, str] = Depends(current_admin)) -> dict[str, str]:
    admins = _admins()
    for item in admins:
        if item.get("username") == admin["username"]:
            if not bcrypt.checkpw(payload.current_password.encode(), str(item["password_hash"]).encode()):
                raise HTTPException(400, "Current password is incorrect")
            item["password_hash"] = bcrypt.hashpw(payload.new_password.encode(), bcrypt.gensalt()).decode()
            item["must_change_password"] = False
            write(ADMINS, admins)
            log_activity(admin["username"], "change_password", admin["username"])
            return {"status": "password_changed"}
    raise HTTPException(404, "Admin not found")


@router.get("/dashboard")
def dashboard(_: dict[str, str] = Depends(current_admin)) -> dict[str, object]:
    projects = [item for item in repo.projects.values() if not item.archived]
    pending = [item for item in repo.concerns.values() if item.status == "queued"]
    return {"total_projects": len(projects), "by_status": {status: sum(item.status == status for item in projects) for status in ("planned", "ongoing", "delayed", "completed")}, "pending_concerns": len(pending), "total_allocated": sum(item.budget_allocated for item in projects), "total_spent": sum(item.budget_spent for item in projects), "recent_activity": read(ACTIVITY, [])[:10]}


@router.get("/projects")
def admin_projects(search: str = "", status: str | None = None, category: str | None = None, _: dict[str, str] = Depends(current_admin)) -> dict[str, object]:
    values = linear_search([item for item in repo.projects.values() if not item.archived], search)
    values = [item for item in values if (not status or item.status == status) and (not category or item.category == category)]
    return {"items": values, "total": len(values)}


@router.post("/projects")
def create_project(payload: Project, admin: dict[str, str] = Depends(current_admin)) -> Project:
    if payload.id in repo.projects:
        raise HTTPException(409, "Project ID already exists")
    repo.projects[payload.id] = payload
    repo.save()
    log_activity(admin["username"], "create_project", payload.id)
    return payload


@router.put("/projects/{project_id}")
def edit_project(project_id: str, payload: Project, admin: dict[str, str] = Depends(current_admin)) -> Project:
    if project_id not in repo.projects:
        raise HTTPException(404, "Project not found")
    payload.id = project_id
    repo.projects[project_id] = payload
    repo.save()
    log_activity(admin["username"], "edit_project", project_id)
    return payload


@router.delete("/projects/{project_id}")
def archive_project(project_id: str, admin: dict[str, str] = Depends(current_admin)) -> dict[str, str]:
    if project_id not in repo.projects:
        raise HTTPException(404, "Project not found")
    repo.projects[project_id].archived = True
    repo.save()
    log_activity(admin["username"], "archive_project", project_id)
    return {"status": "archived", "id": project_id}


@router.post("/projects/{project_id}/updates")
def admin_update(project_id: str, payload: AdminUpdatePayload, admin: dict[str, str] = Depends(current_admin)) -> Project:
    if project_id not in repo.projects or repo.projects[project_id].archived:
        raise HTTPException(404, "Project not found")
    project = repo.projects[project_id]
    project = repo.append_update(project, payload.note, payload.percent_complete, payload.photo_urls[0] if payload.photo_urls else None)
    if payload.amount_spent is not None:
        project.budget_spent = payload.amount_spent
        repo.save()
    log_activity(admin["username"], "post_update", project_id)
    return project


@router.get("/budget")
def admin_budget(_: dict[str, str] = Depends(current_admin)) -> dict[str, object]:
    return {"items": list(repo.budgets.values()), "total": len(repo.budgets)}


@router.post("/budget")
def create_budget(payload: BudgetRecord, admin: dict[str, str] = Depends(current_admin)) -> BudgetRecord:
    if payload.id in repo.budgets:
        raise HTTPException(409, "Budget ID already exists")
    repo.budgets[payload.id] = payload
    repo.save()
    log_activity(admin["username"], "create_budget", payload.id)
    return payload


@router.put("/budget/{budget_id}")
def edit_budget(budget_id: str, payload: BudgetRecord, admin: dict[str, str] = Depends(current_admin)) -> BudgetRecord:
    if budget_id not in repo.budgets:
        raise HTTPException(404, "Budget record not found")
    payload.id = budget_id
    repo.budgets[budget_id] = payload
    repo.save()
    log_activity(admin["username"], "edit_budget", budget_id)
    return payload


@router.get("/concerns/queue")
def concern_queue(_: dict[str, str] = Depends(current_admin)) -> dict[str, object]:
    return {"items": [repo.concerns[item_id] for item_id in repo.queues]}


@router.post("/concerns/next/process")
def process_next(admin: dict[str, str] = Depends(current_admin)) -> Concern:
    concern = repo.next_review()
    if concern is None:
        raise HTTPException(404, "Review queue is empty")
    log_activity(admin["username"], "process_concern", concern.id)
    return concern


@router.put("/concerns/{concern_id}")
def update_concern(concern_id: str, payload: ConcernAdminPayload, admin: dict[str, str] = Depends(current_admin)) -> Concern:
    if concern_id not in repo.concerns:
        raise HTTPException(404, "Concern not found")
    concern = repo.concerns[concern_id]
    if payload.status:
        concern.status = payload.status
    if payload.message:
        from app.models.domain import OfficialResponse
        concern.responses.append(OfficialResponse(id=f"admin-{secrets.token_hex(4)}", date=date.today(), message=payload.message, responder_name=payload.responder_name, responder_role=payload.responder_role))
        concern.status = "responded"
    repo.save()
    log_activity(admin["username"], "update_concern", concern_id)
    return concern


@router.get("/activity")
def activity(_: dict[str, str] = Depends(current_admin)) -> dict[str, object]:
    return {"items": read(ACTIVITY, [])}


@router.post("/uploads")
async def upload(file: UploadFile = File(...), _: dict[str, str] = Depends(current_admin)) -> dict[str, str]:
    extension = Path(file.filename or "").suffix.lower()
    if extension not in {".jpg", ".jpeg", ".png", ".webp"}:
        raise HTTPException(400, "Only jpg, png, and webp images are accepted")
    content = await file.read(5 * 1024 * 1024 + 1)
    if len(content) > 5 * 1024 * 1024:
        raise HTTPException(413, "Image must be 5 MB or smaller")
    uploads = ROOT / "uploads"
    uploads.mkdir(parents=True, exist_ok=True)
    filename = f"{secrets.token_hex(16)}{extension}"
    (uploads / filename).write_bytes(content)
    return {"url": f"/uploads/{filename}"}
