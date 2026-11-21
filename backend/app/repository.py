import json
import os
import tempfile
from datetime import date
from pathlib import Path
from threading import Lock
from uuid import uuid4
from app.models.domain import BudgetRecord, Concern, OfficialResponse, Project, ProgressUpdate
from app.structures.linked_list import SinglyLinkedList
from app.structures.queue import FifoQueue

ROOT = Path(__file__).resolve().parents[1]
SEED = ROOT / "data" / "seed"
RUNTIME = ROOT / "data" / "runtime" / "state.json"


class Repository:
    def __init__(self) -> None:
        self.lock = Lock()
        self.projects: dict[str, Project] = {}
        self.budgets: dict[str, BudgetRecord] = {}
        self.concerns: dict[str, Concern] = {}
        self.queues: FifoQueue[str] = FifoQueue()
        self.load()

    def load(self) -> None:
        source = RUNTIME if RUNTIME.exists() else SEED / "state.json"
        payload = json.loads(source.read_text(encoding="utf-8"))
        self.projects = {p["id"]: Project.model_validate(p) for p in payload["projects"]}
        self.budgets = {b["id"]: BudgetRecord.model_validate(b) for b in payload["budgets"]}
        self.concerns = {c["id"]: Concern.model_validate(c) for c in payload["concerns"]}
        self.queues = FifoQueue([c["id"] for c in payload["concerns"] if c["status"] == "queued"])

    def save(self) -> None:
        payload = {"projects": [p.model_dump(mode="json") for p in self.projects.values()], "budgets": [b.model_dump(mode="json") for b in self.budgets.values()], "concerns": [c.model_dump(mode="json") for c in self.concerns.values()]}
        RUNTIME.parent.mkdir(parents=True, exist_ok=True)
        fd, temp_name = tempfile.mkstemp(dir=RUNTIME.parent, suffix=".tmp")
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as handle:
                json.dump(payload, handle, indent=2)
            os.replace(temp_name, RUNTIME)
        finally:
            if os.path.exists(temp_name):
                os.unlink(temp_name)

    def reset(self) -> None:
        with self.lock:
            if RUNTIME.exists(): RUNTIME.unlink()
            self.load()

    def add_concern(self, concern: Concern) -> Concern:
        with self.lock:
            self.concerns[concern.id] = concern
            self.queues.enqueue(concern.id)
            self.save()
            return concern

    def next_review(self) -> Concern | None:
        with self.lock:
            concern_id = self.queues.dequeue()
            if concern_id is None: return None
            concern = self.concerns[concern_id]
            concern.status = "under_review"
            concern.queue_position = 0
            self.save()
            return concern

    def append_update(self, project: Project, note: str, percent: int, photo_url: str | None, status: str | None = None) -> Project:
        with self.lock:
            updates = SinglyLinkedList(project.updates)
            updates.append(ProgressUpdate(id=f"u-{uuid4().hex[:8]}", date=date.today(), note=note, percent_complete=percent, photo_url=photo_url, posted_by="Demo Official"))
            project.updates = updates.to_list()
            if status is not None:
                project.status = status  # type: ignore[assignment]
            self.save()
            return project

