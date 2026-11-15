from __future__ import annotations

import base64
import hashlib
import hmac
import os
import re
import secrets
import sqlite3
from contextlib import closing
from datetime import UTC, datetime, timedelta
from typing import Literal

from fastapi import Cookie, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator

from .db import connect, delete_user_db, init_user_db


SESSION_COOKIE = "structz_session"
SESSION_TTL_SECONDS = 7 * 24 * 60 * 60
PASSWORD_ITERATIONS = 310_000
USERNAME_PATTERN = re.compile(r"^[A-Za-z][0-9]{8}$")


def _normalize_username(value: str) -> str:
    return str(value or "").strip()


def _validate_username(value: str) -> str:
    username = _normalize_username(value)
    if not USERNAME_PATTERN.fullmatch(username):
        raise ValueError("账号格式必须为 1 位字母加 8 位数字，例如 A12345678")
    return username


class LoginRequest(BaseModel):
    username: str = Field(min_length=9, max_length=9)
    password: str = Field(min_length=1, max_length=128)

    @field_validator("username")
    @classmethod
    def clean_username(cls, value: str) -> str:
        return _validate_username(value)


class ChangePasswordRequest(BaseModel):
    currentPassword: str = Field(min_length=1, max_length=128)
    newPassword: str = Field(min_length=6, max_length=128)


class CreateAccountRequest(BaseModel):
    username: str = Field(min_length=9, max_length=9)
    role: Literal["admin", "user"] = "user"

    @field_validator("username")
    @classmethod
    def clean_username(cls, value: str) -> str:
        return _validate_username(value)


class AuthUser(BaseModel):
    username: str
    role: Literal["admin", "user"]
    mustChangePassword: bool
    createdAt: str


class AuthStatus(BaseModel):
    authenticated: bool
    user: AuthUser | None = None


class AccountList(BaseModel):
    users: list[AuthUser] = Field(default_factory=list)


class AccountSecret(BaseModel):
    username: str
    defaultPassword: str


class LogoutResult(BaseModel):
    loggedOut: bool = True


AUTH_SCHEMA = """
CREATE TABLE IF NOT EXISTS user_accounts (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('admin', 'user')),
    must_change_password INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS user_sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES user_accounts(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_user_sessions_user ON user_sessions(user_id);
"""


def _utc_now() -> datetime:
    return datetime.now(UTC)


def _iso(value: datetime) -> str:
    return value.isoformat(timespec="seconds")


def _hash_password(password: str, salt: bytes | None = None) -> str:
    salt = salt or secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        salt,
        PASSWORD_ITERATIONS,
    )
    return "$".join(
        (
            "pbkdf2_sha256",
            str(PASSWORD_ITERATIONS),
            base64.urlsafe_b64encode(salt).decode("ascii"),
            base64.urlsafe_b64encode(digest).decode("ascii"),
        )
    )


def _verify_password(password: str, encoded: str) -> bool:
    try:
        algorithm, iterations, salt_text, digest_text = encoded.split("$", 3)
        if algorithm != "pbkdf2_sha256":
            return False
        salt = base64.urlsafe_b64decode(salt_text.encode("ascii"))
        expected = base64.urlsafe_b64decode(digest_text.encode("ascii"))
        actual = hashlib.pbkdf2_hmac(
            "sha256",
            password.encode("utf-8"),
            salt,
            int(iterations),
        )
    except (ValueError, TypeError):
        return False
    return hmac.compare_digest(actual, expected)


def _token_hash(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def _user_from_row(row: sqlite3.Row) -> AuthUser:
    return AuthUser(
        username=row["username"],
        role=row["role"],
        mustChangePassword=bool(row["must_change_password"]),
        createdAt=row["created_at"],
    )


def _bootstrap_admin() -> tuple[str, str]:
    username = _normalize_username(os.environ.get("STRUCTZ_ADMIN_USERNAME", "A00000000"))
    if not USERNAME_PATTERN.fullmatch(username):
        username = "A00000000"
    password = os.environ.get("STRUCTZ_ADMIN_PASSWORD") or username[-6:]
    return username, password


def init_auth() -> None:
    now = _iso(_utc_now())
    with closing(connect()) as conn, conn:
        conn.executescript(AUTH_SCHEMA)
        conn.execute("DELETE FROM user_sessions WHERE expires_at <= ?", (now,))
        count = conn.execute("SELECT COUNT(*) AS count FROM user_accounts").fetchone()["count"]
        if count:
            return
        username, password = _bootstrap_admin()
        conn.execute(
            """
            INSERT INTO user_accounts
                (id, username, password_hash, role, must_change_password, created_at, updated_at)
            VALUES (?, ?, ?, 'admin', 1, ?, ?)
            """,
            (f"usr-{secrets.token_hex(8)}", username, _hash_password(password), now, now),
        )


def login_user(username: str, password: str) -> tuple[str, AuthUser] | None:
    normalized = _normalize_username(username)
    with closing(connect()) as conn, conn:
        row = conn.execute(
            "SELECT * FROM user_accounts WHERE username = ? COLLATE NOCASE",
            (normalized,),
        ).fetchone()
        if row is None or not _verify_password(password, row["password_hash"]):
            return None
        token = secrets.token_urlsafe(32)
        now = _utc_now()
        expires = now + timedelta(seconds=SESSION_TTL_SECONDS)
        conn.execute("DELETE FROM user_sessions WHERE expires_at <= ?", (_iso(now),))
        conn.execute(
            """
            INSERT INTO user_sessions(token_hash, user_id, created_at, expires_at)
            VALUES (?, ?, ?, ?)
            """,
            (_token_hash(token), row["id"], _iso(now), _iso(expires)),
        )
    init_user_db(row["username"])
    return token, _user_from_row(row)


def logout_session(token: str | None) -> None:
    if not token:
        return
    with closing(connect()) as conn, conn:
        conn.execute("DELETE FROM user_sessions WHERE token_hash = ?", (_token_hash(token),))


def user_for_token(token: str | None) -> AuthUser | None:
    if not token:
        return None
    with closing(connect()) as conn:
        row = conn.execute(
            """
            SELECT ua.*
            FROM user_sessions us
            JOIN user_accounts ua ON ua.id = us.user_id
            WHERE us.token_hash = ? AND us.expires_at > ?
            """,
            (_token_hash(token), _iso(_utc_now())),
        ).fetchone()
    return _user_from_row(row) if row else None


def require_user(
    session_token: str | None = Cookie(default=None, alias=SESSION_COOKIE),
) -> AuthUser:
    user = user_for_token(session_token)
    if user is None:
        raise HTTPException(status_code=401, detail="请先登录")
    return user


def require_admin(user: AuthUser = Depends(require_user)) -> AuthUser:
    if user.role != "admin":
        raise HTTPException(status_code=403, detail="需要管理员权限")
    return user


def change_password(username: str, current_password: str, new_password: str) -> AuthUser:
    with closing(connect()) as conn, conn:
        row = conn.execute(
            "SELECT * FROM user_accounts WHERE username = ? COLLATE NOCASE",
            (username,),
        ).fetchone()
        if row is None:
            raise LookupError("账号不存在")
        if not _verify_password(current_password, row["password_hash"]):
            raise ValueError("当前密码不正确")
        conn.execute(
            """
            UPDATE user_accounts
            SET password_hash = ?, must_change_password = 0, updated_at = ?
            WHERE id = ?
            """,
            (_hash_password(new_password), _iso(_utc_now()), row["id"]),
        )
        row = conn.execute("SELECT * FROM user_accounts WHERE id = ?", (row["id"],)).fetchone()
    return _user_from_row(row)


def list_accounts() -> list[AuthUser]:
    with closing(connect()) as conn:
        rows = conn.execute(
            "SELECT * FROM user_accounts ORDER BY created_at, username"
        ).fetchall()
    return [_user_from_row(row) for row in rows]


def create_account(username: str, role: Literal["admin", "user"]) -> tuple[AuthUser, str]:
    default_password = username[-6:]
    now = _iso(_utc_now())
    with closing(connect()) as conn, conn:
        try:
            conn.execute(
                """
                INSERT INTO user_accounts
                    (id, username, password_hash, role, must_change_password, created_at, updated_at)
                VALUES (?, ?, ?, ?, 1, ?, ?)
                """,
                (
                    f"usr-{secrets.token_hex(8)}",
                    username,
                    _hash_password(default_password),
                    role,
                    now,
                    now,
                ),
            )
        except sqlite3.IntegrityError as exc:
            raise ValueError("该账号已存在") from exc
        row = conn.execute(
            "SELECT * FROM user_accounts WHERE username = ? COLLATE NOCASE",
            (username,),
        ).fetchone()
    delete_user_db(username)
    init_user_db(username)
    return _user_from_row(row), default_password


def reset_account_password(username: str) -> tuple[str, str]:
    with closing(connect()) as conn, conn:
        row = conn.execute(
            "SELECT id, username FROM user_accounts WHERE username = ? COLLATE NOCASE",
            (username,),
        ).fetchone()
        if row is None:
            raise LookupError("账号不存在")
        default_password = row["username"][-6:]
        conn.execute(
            """
            UPDATE user_accounts
            SET password_hash = ?, must_change_password = 1, updated_at = ?
            WHERE id = ?
            """,
            (_hash_password(default_password), _iso(_utc_now()), row["id"]),
        )
        conn.execute("DELETE FROM user_sessions WHERE user_id = ?", (row["id"],))
    return row["username"], default_password


def delete_account(username: str, actor_username: str) -> None:
    with closing(connect()) as conn, conn:
        row = conn.execute(
            "SELECT id, username, role FROM user_accounts WHERE username = ? COLLATE NOCASE",
            (username,),
        ).fetchone()
        if row is None:
            raise LookupError("账号不存在")
        if row["username"].upper() == actor_username.upper():
            raise ValueError("不能删除当前登录账号")
        if row["role"] == "admin":
            admin_count = conn.execute(
                "SELECT COUNT(*) AS count FROM user_accounts WHERE role = 'admin'"
            ).fetchone()["count"]
            if admin_count <= 1:
                raise ValueError("不能删除最后一个管理员账号")
        conn.execute("DELETE FROM user_accounts WHERE id = ?", (row["id"],))
        deleted_username = row["username"]
    delete_user_db(deleted_username)
