from datetime import date
from typing import Literal
from pydantic import BaseModel, Field

Status = Literal["planned", "ongoing", "delayed", "completed", "cancelled"]
ConcernStatus = Literal["queued", "under_review", "responded", "resolved", "closed"]
ConcernType = Literal["suggestion", "problem_report", "question", "petition"]


class DocumentRef(BaseModel):
    id: str
    title: str
    type: Literal["pdf", "image", "other"]
    url: str
    uploaded_on: date


class ProgressUpdate(BaseModel):
    id: str
    date: date
    note: str
    percent_complete: int = Field(ge=0, le=100)
    photo_url: str | None = None
    posted_by: str


class Project(BaseModel):
    id: str
    name: str
    description: str
    category: str
    purok_or_location_name: str
    latitude: float
    longitude: float
    budget_allocated: float = Field(ge=0)
    budget_spent: float = Field(ge=0)
    start_date: date
    target_end_date: date
    status: Status
    updates: list[ProgressUpdate]
    documents: list[DocumentRef] = []
    archived: bool = False


class BudgetRecord(BaseModel):
    id: str
    fiscal_year: int
    category: str
    allocated: float
    spent: float
    description: str
    documents: list[DocumentRef] = []


class OfficialResponse(BaseModel):
    id: str
    date: date
    message: str
    responder_name: str
    responder_role: str


class Concern(BaseModel):
    id: str
    type: ConcernType
    title: str
    message: str
    related_project_id: str | None = None
    submitted_by_name: str | None = None
    submitted_on: date
    status: ConcernStatus
    queue_position: int = 0
    responses: list[OfficialResponse] = []
    petition_supporters: int = 0


class ConcernCreate(BaseModel):
    type: ConcernType
    title: str = Field(min_length=3, max_length=120)
    message: str = Field(min_length=10, max_length=2000)
    related_project_id: str | None = None
    submitted_by_name: str | None = Field(default=None, max_length=80)


class ResponseCreate(BaseModel):
    message: str = Field(min_length=3, max_length=2000)
    responder_name: str = "Demo Official"
    responder_role: str = "Barangay Information Officer"


class UpdateCreate(BaseModel):
    note: str = Field(min_length=3, max_length=1000)
    percent_complete: int = Field(ge=0, le=100)
    photo_url: str | None = None
    status: Status | None = None

