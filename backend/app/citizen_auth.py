from datetime import datetime, timedelta, timezone
import re
import secrets
from threading import Lock
from uuid import uuid4

import bcrypt
from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel, Field, field_validator

from app.admin_storage import DATA, read, write

router = APIRouter(prefix="/api/auth", tags=["citizen accounts"])
ACCOUNTS = DATA / "citizens.json"
_account_lock = Lock()
_sessions: dict[str, tuple[str, datetime]] = {}
_EMAIL_PATTERN = re.compile(r"^[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@anibs\.sds\.ph$", re.IGNORECASE)


class SignupPayload(BaseModel):
    nickname: str = Field(min_length=2, max_length=40)
    email: str = Field(min_length=6, max_length=254)
    password: str = Field(min_length=8, max_length=64)

    @field_validator("nickname")
    @classmethod
    def normalize_nickname(cls, value: str) -> str:
        value = " ".join(value.split())
        if len(value) < 2:
            raise ValueError("Nickname must contain at least 2 characters")
        return value

    @field_validator("email")
    @classmethod
    def validate_email(cls, value: str) -> str:
        value = value.strip().lower()
        if not _EMAIL_PATTERN.fullmatch(value):
            raise ValueError("Use an email address ending in @anibs.sds.ph")
        return value

    @field_validator("password")
    @classmethod
    def validate_password_bytes(cls, value: str) -> str:
        if len(value.encode("utf-8")) > 72:
            raise ValueError("Password must be 72 bytes or fewer")
        return value


class LoginPayload(BaseModel):
    email: str = Field(min_length=6, max_length=254)
    password: str = Field(min_length=1, max_length=64)

    @field_validator("email")
    @classmethod
    def validate_email(cls, value: str) -> str:
        value = value.strip().lower()
        if not _EMAIL_PATTERN.fullmatch(value):
            raise ValueError("Use an email address ending in @anibs.sds.ph")
        return value

    @field_validator("password")
    @classmethod
    def validate_password_bytes(cls, value: str) -> str:
        if len(value.encode("utf-8")) > 72:
            raise ValueError("Password must be 72 bytes or fewer")
        return value


def _issue_session(account: dict[str, str]) -> dict[str, object]:
    token = secrets.token_urlsafe(32)
    _sessions[token] = (account["id"], datetime.now(timezone.utc) + timedelta(hours=24))
    return {"token": token, "citizen": {"id": account["id"], "nickname": account["nickname"], "email": account["email"]}}


def _current_account(authorization: str | None) -> dict[str, str]:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(401, "Citizen sign in required")
    token = authorization[7:]
    session = _sessions.get(token)
    if session is None:
        raise HTTPException(401, "Citizen session expired; sign in again")
    if session[1] <= datetime.now(timezone.utc):
        _sessions.pop(token, None)
        raise HTTPException(401, "Citizen session expired; sign in again")
    accounts = read(ACCOUNTS, [])
    account = next((item for item in accounts if item.get("id") == session[0]), None)
    if account is None:
        raise HTTPException(401, "Citizen account not found")
    return account


@router.post("/signup")
def signup(payload: SignupPayload) -> dict[str, object]:
    with _account_lock:
        accounts = read(ACCOUNTS, [])
        if any(item.get("email", "").casefold() == payload.email for item in accounts):
            raise HTTPException(409, "An account with this email already exists")
        account = {
            "id": f"citizen-{uuid4().hex}",
            "nickname": payload.nickname,
            "email": payload.email,
            "password_hash": bcrypt.hashpw(payload.password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8"),
        }
        accounts.append(account)
        write(ACCOUNTS, accounts)
    return _issue_session(account)


@router.post("/login")
def login(payload: LoginPayload) -> dict[str, object]:
    accounts = read(ACCOUNTS, [])
    account = next((item for item in accounts if item.get("email", "").casefold() == payload.email), None)
    if account is None or not bcrypt.checkpw(payload.password.encode("utf-8"), account["password_hash"].encode("utf-8")):
        raise HTTPException(401, "Email or password is incorrect")
    return _issue_session(account)


@router.get("/me")
def me(authorization: str | None = Header(default=None)) -> dict[str, str]:
    account = _current_account(authorization)
    return {"id": account["id"], "nickname": account["nickname"], "email": account["email"]}


@router.post("/logout")
def logout(authorization: str | None = Header(default=None)) -> dict[str, str]:
    if authorization and authorization.startswith("Bearer "):
        _sessions.pop(authorization[7:], None)
    return {"status": "logged_out"}
