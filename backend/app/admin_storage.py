import json
import os
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from threading import Lock

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
ADMINS = DATA / "admins.json"
ACTIVITY = DATA / "activity_log.json"
_lock = Lock()


def _write(path: Path, value: object) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, temp_name = tempfile.mkstemp(dir=path.parent, suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            json.dump(value, handle, indent=2)
        os.replace(temp_name, path)
    finally:
        if os.path.exists(temp_name):
            os.unlink(temp_name)


def read(path: Path, default: object) -> object:
    with _lock:
        if not path.exists():
            _write(path, default)
            return default
        return json.loads(path.read_text(encoding="utf-8"))


def write(path: Path, value: object) -> None:
    with _lock:
        _write(path, value)


def log_activity(admin: str, action: str, target: str) -> None:
    entries = read(ACTIVITY, [])
    assert isinstance(entries, list)
    entries.insert(0, {"admin": admin, "action": action, "target": target, "timestamp": datetime.now(timezone.utc).isoformat()})
    write(ACTIVITY, entries[:500])
