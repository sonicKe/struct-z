from __future__ import annotations

import json
import shutil
import sqlite3
import tempfile
from contextlib import asynccontextmanager, closing
from datetime import datetime
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit

import uvicorn
from fastapi import Cookie, Depends, FastAPI, HTTPException, Request, Response
from fastapi.responses import FileResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from starlette.background import BackgroundTask

from .config import APP_VERSION, DB_PATH, POWER2D_URL, PUBLIC_DIR, USERS_DIR, VENDOR_DIR
from .auth import (
    AccountList,
    AccountSecret,
    AuthStatus,
    AuthUser,
    ChangePasswordRequest,
    CreateAccountRequest,
    LoginRequest,
    LogoutResult,
    SESSION_COOKIE,
    SESSION_TTL_SECONDS,
    change_password,
    create_account,
    delete_account,
    init_auth,
    list_accounts,
    login_user,
    logout_session,
    require_admin,
    require_user,
    reset_account_password,
    user_for_token,
)
from .db import (
    connect_user,
    create_project,
    delete_shared_component,
    duplicate_active_project,
    get_active_project_id,
    init_db,
    init_user_db,
    initialize_user_databases,
    list_projects,
    list_shared_components,
    load_snapshot,
    remap_snapshot_ids,
    save_snapshot,
    set_active_project_id,
    upsert_shared_component,
)
from .gif_export import GifExportError, RotateGifPayload, create_rotation_gif
from .models import (
    ProjectList,
    ProjectNameRequest,
    ProjectSnapshot,
    SharedComponent,
    SharedComponentInput,
    SharedComponentList,
    empty_snapshot,
)
from .pptx_export import PptxExportError, StackViewsPayload, create_names_pptx, create_stack_views_pptx
from .sample import sample_snapshot


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    init_auth()
    initialize_user_databases()
    yield


app = FastAPI(title="Silicon Desk API", version=APP_VERSION, lifespan=lifespan)


class NoCacheStaticFiles(StaticFiles):
    async def get_response(self, path: str, scope):
        response = await super().get_response(path, scope)
        if path.endswith((".html", ".js", ".css")) or path in {"", "index.html"}:
            response.headers["Cache-Control"] = "no-cache"
        return response


def _floorplan_redirect_url(request: Request) -> str:
    parts = urlsplit(POWER2D_URL)
    request_host = request.url.hostname
    local_hosts = {"127.0.0.1", "localhost"}
    if request_host in local_hosts and parts.hostname in local_hosts:
        netloc = request_host
        if parts.port:
            netloc = f"{netloc}:{parts.port}"
        parts = parts._replace(netloc=netloc)
    return urlunsplit(parts)


@app.get("/api/health")
def health() -> dict[str, str]:
    return {
        "status": "ok",
        "app": "Silicon Desk",
        "database": str(DB_PATH),
        "users": str(USERS_DIR),
        "floorplan": POWER2D_URL,
    }


@app.get("/", include_in_schema=False)
def home_page() -> FileResponse:
    return FileResponse(
        PUBLIC_DIR / "home.html",
        headers={"Cache-Control": "no-cache"},
    )


@app.get("/index.html", include_in_schema=False)
def legacy_app_entry() -> RedirectResponse:
    return RedirectResponse("/", status_code=307)


@app.get("/structz", include_in_schema=False)
@app.get("/structz/", include_in_schema=False)
def structz_page(
    session_token: str | None = Cookie(default=None, alias=SESSION_COOKIE),
) -> Response:
    if user_for_token(session_token) is None:
        return RedirectResponse("/?next=%2Fstructz", status_code=303)
    return FileResponse(
        PUBLIC_DIR / "index.html",
        headers={"Cache-Control": "no-cache"},
    )


@app.get("/floorplan", include_in_schema=False)
@app.get("/floorplan/", include_in_schema=False)
def floorplan_page(
    request: Request,
    session_token: str | None = Cookie(default=None, alias=SESSION_COOKIE),
) -> Response:
    if user_for_token(session_token) is None:
        return RedirectResponse("/?next=%2Ffloorplan", status_code=303)
    return RedirectResponse(_floorplan_redirect_url(request), status_code=303)


@app.post("/api/auth/login", response_model=AuthStatus)
def auth_login(payload: LoginRequest, response: Response) -> AuthStatus:
    result = login_user(payload.username, payload.password)
    if result is None:
        raise HTTPException(status_code=401, detail="账号或密码不正确")
    token, user = result
    response.set_cookie(
        SESSION_COOKIE,
        token,
        max_age=SESSION_TTL_SECONDS,
        httponly=True,
        samesite="lax",
        path="/",
    )
    return AuthStatus(authenticated=True, user=user)


@app.get("/api/auth/me", response_model=AuthStatus)
def auth_me(
    session_token: str | None = Cookie(default=None, alias=SESSION_COOKIE),
) -> AuthStatus:
    user = user_for_token(session_token)
    return AuthStatus(authenticated=user is not None, user=user)


@app.post("/api/auth/logout", response_model=LogoutResult)
def auth_logout(
    response: Response,
    session_token: str | None = Cookie(default=None, alias=SESSION_COOKIE),
) -> LogoutResult:
    logout_session(session_token)
    response.delete_cookie(SESSION_COOKIE, path="/")
    return LogoutResult()


@app.post("/api/auth/change-password", response_model=AuthUser)
def auth_change_password(
    payload: ChangePasswordRequest,
    user: AuthUser = Depends(require_user),
) -> AuthUser:
    try:
        return change_password(user.username, payload.currentPassword, payload.newPassword)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/api/admin/users", response_model=AccountList)
def admin_list_users(_: AuthUser = Depends(require_admin)) -> AccountList:
    return AccountList(users=list_accounts())


@app.post("/api/admin/users", response_model=AccountSecret)
def admin_create_user(
    payload: CreateAccountRequest,
    _: AuthUser = Depends(require_admin),
) -> AccountSecret:
    try:
        _, default_password = create_account(payload.username, payload.role)
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    return AccountSecret(username=payload.username, defaultPassword=default_password)


@app.post("/api/admin/users/{username}/reset-password", response_model=AccountSecret)
def admin_reset_user(
    username: str,
    _: AuthUser = Depends(require_admin),
) -> AccountSecret:
    try:
        canonical_username, default_password = reset_account_password(username)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    return AccountSecret(username=canonical_username, defaultPassword=default_password)


@app.delete("/api/admin/users/{username}")
def admin_delete_user(
    username: str,
    user: AuthUser = Depends(require_admin),
) -> dict[str, bool]:
    try:
        delete_account(username, user.username)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {"deleted": True}


@app.get("/api/project", response_model=ProjectSnapshot)
def get_project(user: AuthUser = Depends(require_user)) -> ProjectSnapshot:
    return load_snapshot(user.username)


@app.put("/api/project", response_model=ProjectSnapshot)
def put_project(
    snapshot: ProjectSnapshot,
    user: AuthUser = Depends(require_user),
) -> ProjectSnapshot:
    return save_snapshot(snapshot, user.username, get_active_project_id(user.username))


@app.post("/api/project/import", response_model=ProjectSnapshot)
def import_project(
    snapshot: ProjectSnapshot,
    user: AuthUser = Depends(require_user),
) -> ProjectSnapshot:
    return save_snapshot(
        remap_snapshot_ids(snapshot),
        user.username,
        get_active_project_id(user.username),
    )


@app.get("/api/projects", response_model=ProjectList)
def get_projects(user: AuthUser = Depends(require_user)) -> ProjectList:
    return list_projects(user.username)


@app.post("/api/projects", response_model=ProjectSnapshot)
def create_new_project(
    payload: ProjectNameRequest,
    user: AuthUser = Depends(require_user),
) -> ProjectSnapshot:
    return create_project(payload.name, user.username)


@app.post("/api/projects/duplicate", response_model=ProjectSnapshot)
def duplicate_project(
    payload: ProjectNameRequest,
    user: AuthUser = Depends(require_user),
) -> ProjectSnapshot:
    return duplicate_active_project(payload.name, user.username)


@app.post("/api/projects/{project_id}/activate", response_model=ProjectSnapshot)
def activate_project(
    project_id: str,
    user: AuthUser = Depends(require_user),
) -> ProjectSnapshot:
    try:
        return set_active_project_id(project_id, user.username)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.get("/api/shared-components", response_model=SharedComponentList)
def get_shared_components(
    user: AuthUser = Depends(require_user),
) -> SharedComponentList:
    return SharedComponentList(components=list_shared_components(user.username))


@app.post("/api/shared-components", response_model=SharedComponent)
def save_shared_component(
    payload: SharedComponentInput,
    user: AuthUser = Depends(require_user),
) -> SharedComponent:
    try:
        return upsert_shared_component(payload, user.username)
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.delete("/api/shared-components/{component_id}")
def remove_shared_component(
    component_id: str,
    user: AuthUser = Depends(require_user),
) -> dict[str, bool]:
    try:
        delete_shared_component(component_id, user.username)
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {"deleted": True}


@app.get("/api/project/export")
def export_project(user: AuthUser = Depends(require_user)) -> Response:
    snapshot = load_snapshot(user.username)
    filename = datetime.now().strftime("struct-z-%Y%m%d-%H%M.json")
    content = json.dumps(snapshot.model_dump(), ensure_ascii=False, indent=2)
    return Response(
        content=content,
        media_type="application/json",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@app.get("/api/project/export/names.pptx")
def export_structure_names(user: AuthUser = Depends(require_user)) -> FileResponse:
    try:
        path, work_dir = create_names_pptx(load_snapshot(user.username))
    except PptxExportError as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc
    filename = datetime.now().strftime("struct-z-structure-names-%Y%m%d-%H%M.pptx")
    return FileResponse(
        path,
        media_type="application/vnd.openxmlformats-officedocument.presentationml.presentation",
        filename=filename,
        background=BackgroundTask(shutil.rmtree, work_dir, ignore_errors=True),
    )


@app.post("/api/project/export/views.pptx")
def export_stack_views(
    payload: StackViewsPayload,
    _: AuthUser = Depends(require_user),
) -> FileResponse:
    try:
        path, work_dir = create_stack_views_pptx(payload)
    except PptxExportError as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc
    filename = datetime.now().strftime("struct-z-stack-views-%Y%m%d-%H%M.pptx")
    return FileResponse(
        path,
        media_type="application/vnd.openxmlformats-officedocument.presentationml.presentation",
        filename=filename,
        background=BackgroundTask(shutil.rmtree, work_dir, ignore_errors=True),
    )


@app.post("/api/project/export/rotate.gif")
def export_rotation_gif(
    payload: RotateGifPayload,
    _: AuthUser = Depends(require_user),
) -> FileResponse:
    try:
        path, work_dir = create_rotation_gif(payload)
    except GifExportError as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc
    filename = datetime.now().strftime("struct-z-rotation-%Y%m%d-%H%M.gif")
    return FileResponse(
        path,
        media_type="image/gif",
        filename=filename,
        background=BackgroundTask(shutil.rmtree, work_dir, ignore_errors=True),
    )


@app.post("/api/project/reset", response_model=ProjectSnapshot)
def reset_project(user: AuthUser = Depends(require_user)) -> ProjectSnapshot:
    snapshot = empty_snapshot()
    return save_snapshot(
        snapshot,
        user.username,
        get_active_project_id(user.username),
    )


@app.post("/api/project/sample", response_model=ProjectSnapshot)
def load_sample(user: AuthUser = Depends(require_user)) -> ProjectSnapshot:
    return save_snapshot(
        remap_snapshot_ids(sample_snapshot()),
        user.username,
        get_active_project_id(user.username),
    )


@app.get("/api/database")
def download_database(user: AuthUser = Depends(require_user)) -> FileResponse:
    init_user_db(user.username)

    temp = tempfile.NamedTemporaryFile(prefix="struct-z-", suffix=".db", delete=False)
    temp_path = Path(temp.name)
    temp.close()
    with closing(connect_user(user.username)) as source, closing(
        sqlite3.connect(temp_path)
    ) as destination:
        source.backup(destination)

    return FileResponse(
        temp_path,
        media_type="application/vnd.sqlite3",
        filename=(
            f"struct-z-{user.username}-{datetime.now().strftime('%Y%m%d-%H%M')}.db"
        ),
        background=BackgroundTask(temp_path.unlink, missing_ok=True),
    )


app.mount("/vendor", StaticFiles(directory=VENDOR_DIR), name="vendor")
app.mount("/", NoCacheStaticFiles(directory=PUBLIC_DIR, html=True), name="public")


if __name__ == "__main__":
    uvicorn.run("server.main:app", host="127.0.0.1", port=8000, reload=False)
