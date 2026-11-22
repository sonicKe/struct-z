from __future__ import annotations

import hashlib
import os
import sqlite3
import subprocess
import sys
from datetime import UTC, datetime, timedelta
from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent


def _token_hash(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def _iso(value: datetime) -> str:
    return value.isoformat(timespec="seconds")


def _create_fp3d_db(path: Path) -> None:
    now = datetime.now(UTC)
    with sqlite3.connect(path) as conn:
        conn.executescript(
            """
            CREATE TABLE user_accounts (
                id TEXT PRIMARY KEY,
                username TEXT NOT NULL UNIQUE COLLATE NOCASE,
                password_hash TEXT NOT NULL,
                role TEXT NOT NULL,
                must_change_password INTEGER NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            CREATE TABLE user_sessions (
                token_hash TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                created_at TEXT NOT NULL,
                expires_at TEXT NOT NULL
            );
            """
        )
        conn.execute(
            "INSERT INTO user_accounts VALUES (?, ?, '', 'admin', 0, ?, ?)",
            ("usr-fp3d-admin", "A00000000", _iso(now), _iso(now)),
        )
        conn.execute(
            "INSERT INTO user_accounts VALUES (?, ?, '', 'user', 1, ?, ?)",
            ("usr-fp3d-user", "B11111111", _iso(now), _iso(now)),
        )
        for token, user_id, expires in (
            ("admin-token", "usr-fp3d-admin", now + timedelta(hours=1)),
            ("user-token", "usr-fp3d-user", now + timedelta(hours=1)),
            ("expired-token", "usr-fp3d-admin", now - timedelta(minutes=1)),
        ):
            conn.execute(
                "INSERT INTO user_sessions VALUES (?, ?, ?, ?)",
                (_token_hash(token), user_id, _iso(now), _iso(expires)),
            )


TEST_SCRIPT = r"""
import os
import sqlite3
from pathlib import Path

from fastapi.testclient import TestClient
from server.main import app


with TestClient(app) as client:
    client.cookies.clear()
    response = client.get("/", follow_redirects=False)
    assert response.status_code == 303, response.text
    assert response.headers["location"] == "http://127.0.0.1:8000/"

    client.cookies.set("structz_session", "admin-token")
    response = client.get("/api/auth/me")
    assert response.status_code == 200, response.text
    status = response.json()
    assert status["authenticated"] is True
    assert status["authMode"] == "fp3d"
    assert status["user"]["username"] == "A00000000"
    assert status["user"]["role"] == "admin"
    assert status["user"]["authMode"] == "fp3d"
    assert client.get("/api/projects").status_code == 200

    response = client.post(
        "/api/config/base/scenario",
        json={"name": "V13_AUTH_TEST", "description": "integration", "sortOrder": 99},
    )
    assert response.status_code == 200, response.text
    assert client.get("/api/admin/users").status_code == 400
    assert client.post(
        "/api/auth/change-password",
        json={"currentPassword": "000000", "newPassword": "abcdef"},
    ).status_code == 400

    client.cookies.set("structz_session", "user-token")
    response = client.get("/api/auth/me")
    assert response.status_code == 200, response.text
    assert response.json()["user"]["role"] == "user"
    assert client.post(
        "/api/config/base/scenario",
        json={"name": "DENIED", "description": "denied", "sortOrder": 100},
    ).status_code == 403

    client.cookies.set("structz_session", "expired-token")
    response = client.get("/api/auth/me")
    assert response.json()["authenticated"] is False

    client.cookies.set("structz_session", "admin-token")
    response = client.post("/api/auth/logout")
    assert response.status_code == 200, response.text
    assert response.json()["loggedOut"] is True
    assert response.json()["redirectUrl"] == "http://127.0.0.1:8000/"
    assert client.get("/api/auth/me").json()["authenticated"] is False

local_db = Path(os.environ["POWER2D_DATA_DIR"]) / "power2d.db"
with sqlite3.connect(local_db) as conn:
    users = {
        row[0]: row[1]
        for row in conn.execute("SELECT username, role FROM user_accounts").fetchall()
    }
assert users["A00000000"] == "admin"
assert users["B11111111"] == "user"
"""


def test_fp3d_shared_session_auth(tmp_path: Path) -> None:
    fp3d_db = tmp_path / "stackform.db"
    data_dir = tmp_path / "power2d-data"
    _create_fp3d_db(fp3d_db)

    env = os.environ.copy()
    env.update(
        {
            "POWER2D_DATA_DIR": str(data_dir),
            "POWER2D_AUTH_MODE": "fp3d",
            "POWER2D_FP3D_DB": str(fp3d_db),
            "POWER2D_FP3D_HOME_URL": "http://127.0.0.1:8000/",
            "POWER2D_ADMIN_PASSWORD": "000000",
        }
    )
    result = subprocess.run(
        [sys.executable, "-c", TEST_SCRIPT],
        cwd=ROOT,
        env=env,
        capture_output=True,
        text=True,
        timeout=120,
    )
    assert result.returncode == 0, f"STDOUT:\n{result.stdout}\nSTDERR:\n{result.stderr}"

    with sqlite3.connect(fp3d_db) as conn:
        remaining = conn.execute(
            "SELECT COUNT(*) FROM user_sessions WHERE token_hash = ?",
            (_token_hash("admin-token"),),
        ).fetchone()[0]
    assert remaining == 0
