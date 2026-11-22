from __future__ import annotations

import base64
import hashlib
import hmac
import logging
import re
import secrets
import sqlite3
from contextlib import closing
from datetime import UTC, datetime, timedelta

from fastapi import Cookie, Depends, HTTPException, Request

from .config import (
    AUTH_MODE,
    BOOTSTRAP_ADMIN,
    BOOTSTRAP_PASSWORD,
    FP3D_DB_PATH,
    FP3D_SESSION_COOKIE,
    PROXY_ROLE_HEADER,
    PROXY_SECRET,
    PROXY_SECRET_HEADER,
    PROXY_USER_HEADER,
)
from .schemas import AuthUser
from .store import connect


log = logging.getLogger(__name__)

SESSION_COOKIE = "power2d_session"
SESSION_TTL_SECONDS = 7 * 24 * 60 * 60
PASSWORD_ITERATIONS = 310_000
LOCAL_USERNAME_PATTERN = re.compile(r"^[A-Za-z][0-9]{8}$")
PROXY_USERNAME_PATTERN = re.compile(r"^[A-Za-z0-9_.@-]{1,80}$")
EXTERNAL_AUTH_MODES = {"proxy", "fp3d"}


AUTH_SCHEMA = """
CREATE TABLE IF NOT EXISTS user_accounts (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL DEFAULT '',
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


def normalize_local_username(username: str) -> str:
    value = str(username or "").strip()
    if not LOCAL_USERNAME_PATTERN.fullmatch(value):
        raise ValueError("账号格式为 1 位字母 + 8 位数字，例如 A12345678")
    return value


def _user_from_row(row: sqlite3.Row, auth_mode: str | None = None) -> AuthUser:
    mode = auth_mode or (
        "proxy" if AUTH_MODE == "proxy" else "fp3d" if AUTH_MODE == "fp3d" else "local"
    )
    return AuthUser(
        id=row["id"],
        username=row["username"],
        role=row["role"],
        mustChangePassword=bool(row["must_change_password"]),
        createdAt=row["created_at"],
        authMode=mode,
    )


def is_external_auth() -> bool:
    return AUTH_MODE in EXTERNAL_AUTH_MODES


def init_auth() -> None:
    now = _iso(_utc_now())
    with closing(connect()) as conn, conn:
        conn.executescript(AUTH_SCHEMA)
        conn.execute("DELETE FROM user_sessions WHERE expires_at <= ?", (now,))
        count = conn.execute("SELECT COUNT(*) AS count FROM user_accounts").fetchone()["count"]
        if count:
            return
        username = BOOTSTRAP_ADMIN
        if not LOCAL_USERNAME_PATTERN.fullmatch(username):
            username = "A00000000"
        password = BOOTSTRAP_PASSWORD or username[-6:]
        conn.execute(
            """
            INSERT INTO user_accounts
                (id, username, password_hash, role, must_change_password, created_at, updated_at)
            VALUES (?, ?, ?, 'admin', 1, ?, ?)
            """,
            (f"usr_{secrets.token_hex(8)}", username, _hash_password(password), now, now),
        )


def login_user(username: str, password: str) -> tuple[str, AuthUser] | None:
    if is_external_auth():
        raise RuntimeError("Local login is disabled in external auth mode")
    normalized = normalize_local_username(username)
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


def _sync_external_user(
    username: str,
    role: str,
    must_change_password: bool,
    created_at: str,
) -> AuthUser | None:
    normalized = str(username or "").strip()
    if not PROXY_USERNAME_PATTERN.fullmatch(normalized):
        return None
    if role not in {"admin", "user"}:
        role = "user"
    now = _iso(_utc_now())
    remote_created_at = str(created_at or now)
    with closing(connect()) as conn, conn:
        row = conn.execute(
            "SELECT * FROM user_accounts WHERE username = ? COLLATE NOCASE",
            (normalized,),
        ).fetchone()
        if row is None:
            user_id = f"usr_{secrets.token_hex(8)}"
            try:
                conn.execute(
                    """
                    INSERT INTO user_accounts
                        (id, username, password_hash, role, must_change_password, created_at, updated_at)
                    VALUES (?, ?, '', ?, ?, ?, ?)
                    """,
                    (
                        user_id,
                        normalized,
                        role,
                        1 if must_change_password else 0,
                        remote_created_at,
                        now,
                    ),
                )
            except sqlite3.IntegrityError:
                # A parallel first request may have created the same user.
                pass
            row = conn.execute(
                "SELECT * FROM user_accounts WHERE username = ? COLLATE NOCASE",
                (normalized,),
            ).fetchone()
            if row is None:
                return None
        elif (
            row["role"] != role
            or bool(row["must_change_password"]) != must_change_password
        ):
            conn.execute(
                """
                UPDATE user_accounts
                SET role = ?, must_change_password = ?, updated_at = ?
                WHERE id = ?
                """,
                (role, 1 if must_change_password else 0, now, row["id"]),
            )
            row = conn.execute("SELECT * FROM user_accounts WHERE id = ?", (row["id"],)).fetchone()
        return _user_from_row(row, auth_mode="fp3d")


def _fp3d_user(token: str | None) -> AuthUser | None:
    if not token:
        return None
    if not FP3D_DB_PATH.exists():
        log.warning("FP-3D session database is missing: %s", FP3D_DB_PATH)
        return None
    try:
        with closing(sqlite3.connect(FP3D_DB_PATH, timeout=5)) as conn:
            conn.row_factory = sqlite3.Row
            conn.execute("PRAGMA query_only = ON")
            row = conn.execute(
                """
                SELECT ua.username, ua.role, ua.must_change_password, ua.created_at
                FROM user_sessions us
                JOIN user_accounts ua ON ua.id = us.user_id
                WHERE us.token_hash = ? AND us.expires_at > ?
                """,
                (_token_hash(token), _iso(_utc_now())),
            ).fetchone()
    except sqlite3.Error as exc:
        log.warning("Cannot validate FP-3D session from %s: %s", FP3D_DB_PATH, exc)
        return None
    if row is None:
        return None
    return _sync_external_user(
        row["username"],
        str(row["role"] or "user"),
        bool(row["must_change_password"]),
        str(row["created_at"] or ""),
    )


def logout_fp3d_session(token: str | None) -> None:
    if not token or not FP3D_DB_PATH.exists():
        return
    try:
        with closing(sqlite3.connect(FP3D_DB_PATH, timeout=5)) as conn, conn:
            conn.execute(
                "DELETE FROM user_sessions WHERE token_hash = ?",
                (_token_hash(token),),
            )
    except sqlite3.Error as exc:
        log.warning("Cannot clear FP-3D session from %s: %s", FP3D_DB_PATH, exc)


def _proxy_user(request: Request) -> AuthUser | None:
    if AUTH_MODE != "proxy":
        return None
    if PROXY_SECRET:
        supplied = request.headers.get(PROXY_SECRET_HEADER, "")
        if not hmac.compare_digest(supplied, PROXY_SECRET):
            return None
    raw_username = request.headers.get(PROXY_USER_HEADER, "").strip()
    if not raw_username or not PROXY_USERNAME_PATTERN.fullmatch(raw_username):
        return None
    role = request.headers.get(PROXY_ROLE_HEADER, "user").strip().lower()
    if role not in {"admin", "user"}:
        role = "user"
    now = _iso(_utc_now())
    with closing(connect()) as conn, conn:
        row = conn.execute(
            "SELECT * FROM user_accounts WHERE username = ? COLLATE NOCASE",
            (raw_username,),
        ).fetchone()
        if row is None:
            user_id = f"usr_{secrets.token_hex(8)}"
            conn.execute(
                """
                INSERT INTO user_accounts
                    (id, username, password_hash, role, must_change_password, created_at, updated_at)
                VALUES (?, ?, '', ?, 0, ?, ?)
                """,
                (user_id, raw_username, role, now, now),
            )
            row = conn.execute("SELECT * FROM user_accounts WHERE id = ?", (user_id,)).fetchone()
        elif row["role"] != role:
            conn.execute(
                "UPDATE user_accounts SET role = ?, updated_at = ? WHERE id = ?",
                (role, now, row["id"]),
            )
            row = conn.execute("SELECT * FROM user_accounts WHERE id = ?", (row["id"],)).fetchone()
    return _user_from_row(row)


def resolve_user(request: Request, token: str | None) -> AuthUser | None:
    if AUTH_MODE == "proxy":
        # Proxy mode is strict: a valid gateway identity is the only way in.
        return _proxy_user(request)
    if AUTH_MODE == "fp3d":
        return _fp3d_user(request.cookies.get(FP3D_SESSION_COOKIE))
    return user_for_token(token)


def require_user(
    request: Request,
    session_token: str | None = Cookie(default=None, alias=SESSION_COOKIE),
) -> AuthUser:
    user = resolve_user(request, session_token)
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
            "SELECT * FROM user_accounts ORDER BY created_at, username COLLATE NOCASE"
        ).fetchall()
    return [_user_from_row(row) for row in rows]


def create_account(username: str, role: str) -> tuple[AuthUser, str]:
    normalized = normalize_local_username(username)
    if role not in {"admin", "user"}:
        role = "user"
    default_password = normalized[-6:]
    now = _iso(_utc_now())
    with closing(connect()) as conn, conn:
        try:
            user_id = f"usr_{secrets.token_hex(8)}"
            conn.execute(
                """
                INSERT INTO user_accounts
                    (id, username, password_hash, role, must_change_password, created_at, updated_at)
                VALUES (?, ?, ?, ?, 1, ?, ?)
                """,
                (user_id, normalized, _hash_password(default_password), role, now, now),
            )
        except sqlite3.IntegrityError as exc:
            raise ValueError("该账号已存在") from exc
        row = conn.execute("SELECT * FROM user_accounts WHERE id = ?", (user_id,)).fetchone()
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


def delete_account(username: str, actor: AuthUser) -> None:
    with closing(connect()) as conn, conn:
        row = conn.execute(
            "SELECT id, username, role FROM user_accounts WHERE username = ? COLLATE NOCASE",
            (username,),
        ).fetchone()
        if row is None:
            raise LookupError("账号不存在")
        if row["id"] == actor.id:
            raise ValueError("不能删除当前登录账号")
        if row["role"] == "admin":
            admin_count = conn.execute(
                "SELECT COUNT(*) AS count FROM user_accounts WHERE role = 'admin'"
            ).fetchone()["count"]
            if admin_count <= 1:
                raise ValueError("不能删除最后一个管理员账号")
        conn.execute("DELETE FROM user_accounts WHERE id = ?", (row["id"],))
