from __future__ import annotations

import logging
from contextlib import asynccontextmanager
from typing import Any
from urllib.parse import quote
from urllib.parse import urlsplit, urlunsplit

import uvicorn
from fastapi import Cookie, Depends, FastAPI, HTTPException, Request, Response
from fastapi.responses import FileResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles

from .auth import (
    SESSION_COOKIE,
    SESSION_TTL_SECONDS,
    AUTH_MODE,
    FP3D_SESSION_COOKIE,
    AuthUser,
    change_password,
    create_account,
    delete_account,
    init_auth,
    is_external_auth,
    list_accounts,
    login_user,
    logout_fp3d_session,
    logout_session,
    require_admin,
    require_user,
    reset_account_password,
    resolve_user,
)
from .config import APP_NAME, APP_VERSION, DB_PATH, FP3D_DB_PATH, FP3D_HOME_URL, HOST, PORT, PUBLIC_DIR
from .schemas import (
    AccountList,
    AccountSecret,
    AuthStatus,
    ChangePasswordRequest,
    ChipContent,
    ChipImportRequest,
    ConfigKind,
    ConfigOptionContent,
    CreateAccountRequest,
    LoginRequest,
    ModuleContent,
    ModuleImportRequest,
    ProjectContent,
    ProjectCopyRequest,
    PowerMapRequest,
    PowerReportRequest,
    PropertyKeyContent,
    ShareRequest,
)
from .power_report import build_power_workbook, safe_report_filename
from .power_map import build_power_map_workbook, safe_map_filename
from .store import (
    count_owned,
    copy_project,
    create_chip,
    create_config_option,
    create_module,
    create_property_key,
    create_project,
    delete_chip,
    delete_config_option,
    delete_module,
    delete_property_key,
    duplicate_chip,
    duplicate_module,
    get_chip,
    get_base_config,
    get_module,
    get_project,
    import_chip_bundle,
    import_chips,
    import_modules,
    init_store,
    list_chips,
    list_modules,
    list_projects,
    list_property_keys,
    seed_sample,
    share_chip,
    share_module,
    update_config_option,
    update_chip,
    update_module,
    update_property_key,
    update_project,
)


log = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_auth()
    init_store()
    yield


app = FastAPI(title=f"{APP_NAME} API", version=APP_VERSION, lifespan=lifespan)


class NoCacheStaticFiles(StaticFiles):
    async def get_response(self, path: str, scope):
        response = await super().get_response(path, scope)
        if path.endswith((".html", ".js", ".css")):
            response.headers["Cache-Control"] = "no-cache"
        return response


def _host_compatible_url(url: str, request: Request) -> str:
    """Keep localhost and 127.0.0.1 on the same host so the shared cookie survives."""
    parts = urlsplit(url)
    request_host = request.url.hostname
    local_hosts = {"127.0.0.1", "localhost"}
    if request_host in local_hosts and parts.hostname in local_hosts:
        netloc = request_host
        if parts.port:
            netloc = f"{netloc}:{parts.port}"
        parts = parts._replace(netloc=netloc)
    return urlunsplit(parts)


app.mount("/static", NoCacheStaticFiles(directory=PUBLIC_DIR), name="static")


@app.get("/api/health")
def health() -> dict[str, str]:
    return {
        "status": "ok",
        "app": APP_NAME,
        "version": APP_VERSION,
        "database": str(DB_PATH),
        "authMode": AUTH_MODE,
        "fp3dDatabase": str(FP3D_DB_PATH),
    }


@app.post("/api/power-report")
def api_power_report(
    payload: PowerReportRequest,
    _: AuthUser = Depends(require_user),
) -> Response:
    try:
        content, fallback_name = build_power_workbook(
            title=payload.title,
            chip_name=payload.chipName,
            filters=payload.filters,
            columns=[column.model_dump() for column in payload.columns],
            rows=payload.rows,
            totals=payload.totals,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    requested_name = safe_report_filename(payload.filename)
    disposition = (
        f"attachment; filename={fallback_name}; "
        f"filename*=UTF-8''{quote(requested_name, safe='')}"
    )
    return Response(
        content=content.getvalue(),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": disposition, "Cache-Control": "no-store"},
    )


@app.post("/api/power-map")
def api_power_map(
    payload: PowerMapRequest,
    _: AuthUser = Depends(require_user),
) -> Response:
    content, fallback_name = build_power_map_workbook(
        chip_name=payload.chipName,
        chip_width=payload.chipWidth,
        chip_height=payload.chipHeight,
        filters=payload.filters,
        metric=payload.metric,
        grid_cols=payload.gridCols,
        grid_rows=payload.gridRows,
        instances=[instance.model_dump() for instance in payload.instances],
    )
    requested_name = safe_map_filename(payload.filename or f"{payload.chipName or 'chip'}-power-map.xlsx")
    disposition = (
        f"attachment; filename={fallback_name}; "
        f"filename*=UTF-8''{quote(requested_name, safe='')}"
    )
    return Response(
        content=content.getvalue(),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": disposition, "Cache-Control": "no-store"},
    )


@app.get("/", include_in_schema=False)
def index(
    request: Request,
    session_token: str | None = Cookie(default=None, alias=SESSION_COOKIE),
) -> Response:
    if AUTH_MODE == "fp3d" and resolve_user(request, session_token) is None:
        return RedirectResponse(_host_compatible_url(FP3D_HOME_URL, request), status_code=303)
    return FileResponse(PUBLIC_DIR / "index.html", headers={"Cache-Control": "no-cache"})


@app.get("/api/auth/me", response_model=AuthStatus)
def auth_me(
    request: Request,
    session_token: str | None = Cookie(default=None, alias=SESSION_COOKIE),
) -> AuthStatus:
    user = resolve_user(request, session_token)
    return AuthStatus(
        authenticated=user is not None,
        user=user,
        authMode=AUTH_MODE if AUTH_MODE in {"local", "proxy", "fp3d"} else "local",
        loginUrl=_host_compatible_url(FP3D_HOME_URL, request) if AUTH_MODE == "fp3d" else "",
    )


@app.post("/api/auth/login", response_model=AuthStatus)
def auth_login(payload: LoginRequest, response: Response) -> AuthStatus:
    if is_external_auth():
        raise HTTPException(status_code=400, detail="当前由 FP-3D 统一认证接管登录")
    try:
        result = login_user(payload.username, payload.password)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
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
    return AuthStatus(authenticated=True, user=user, authMode="local")


@app.post("/api/auth/logout")
def auth_logout(
    request: Request,
    response: Response,
    session_token: str | None = Cookie(default=None, alias=SESSION_COOKIE),
) -> dict[str, Any]:
    if AUTH_MODE == "fp3d":
        logout_fp3d_session(request.cookies.get(FP3D_SESSION_COOKIE))
        response.delete_cookie(FP3D_SESSION_COOKIE, path="/")
    else:
        logout_session(session_token)
    response.delete_cookie(SESSION_COOKIE, path="/")
    return {
        "loggedOut": True,
        "redirectUrl": (
            _host_compatible_url(FP3D_HOME_URL, request) if AUTH_MODE == "fp3d" else ""
        ),
    }


@app.post("/api/auth/change-password", response_model=AuthUser)
def auth_change_password(
    payload: ChangePasswordRequest,
    user: AuthUser = Depends(require_user),
) -> AuthUser:
    if user.authMode != "local":
        raise HTTPException(status_code=400, detail="密码由 FP-3D 统一账户系统管理")
    try:
        return change_password(user.username, payload.currentPassword, payload.newPassword)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/api/admin/users", response_model=AccountList)
def admin_list_users(_: AuthUser = Depends(require_admin)) -> AccountList:
    if is_external_auth():
        raise HTTPException(status_code=400, detail="账号由 FP-3D 统一管理")
    return AccountList(users=list_accounts())


@app.post("/api/admin/users", response_model=AccountSecret)
def admin_create_user(
    payload: CreateAccountRequest,
    _: AuthUser = Depends(require_admin),
) -> AccountSecret:
    if is_external_auth():
        raise HTTPException(status_code=400, detail="账号由 FP-3D 统一管理")
    try:
        _, default_password = create_account(payload.username, payload.role)
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    return AccountSecret(username=payload.username, defaultPassword=default_password)


@app.post("/api/admin/users/{username}/reset-password", response_model=AccountSecret)
def admin_reset_user(username: str, user: AuthUser = Depends(require_admin)) -> AccountSecret:
    if is_external_auth():
        raise HTTPException(status_code=400, detail="账号由 FP-3D 统一管理")
    if username.casefold() == user.username.casefold():
        raise HTTPException(status_code=400, detail="请使用“我的账号”修改自己的密码")
    try:
        canonical, default_password = reset_account_password(username)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    return AccountSecret(username=canonical, defaultPassword=default_password)


@app.delete("/api/admin/users/{username}")
def admin_delete_user(username: str, user: AuthUser = Depends(require_admin)) -> dict[str, bool]:
    if is_external_auth():
        raise HTTPException(status_code=400, detail="账号由 FP-3D 统一管理")
    try:
        delete_account(username, user)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {"deleted": True}


@app.get("/api/projects")
def api_list_projects(user: AuthUser = Depends(require_user)) -> list[dict[str, Any]]:
    return list_projects(user.id)


@app.post("/api/projects", response_model=dict)
def api_create_project(
    payload: ProjectContent,
    user: AuthUser = Depends(require_user),
) -> dict[str, Any]:
    try:
        return create_project(user.id, payload.name, payload.description)
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc


@app.get("/api/projects/{project_id}", response_model=dict)
def api_get_project(project_id: str, user: AuthUser = Depends(require_user)) -> dict[str, Any]:
    project = get_project(project_id, user.id)
    if project is None:
        raise HTTPException(status_code=404, detail="项目不存在或无权访问")
    return project


@app.put("/api/projects/{project_id}", response_model=dict)
def api_update_project(
    project_id: str,
    payload: ProjectContent,
    user: AuthUser = Depends(require_user),
) -> dict[str, Any]:
    try:
        project = update_project(project_id, user.id, payload.name, payload.description)
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    if project is None:
        raise HTTPException(status_code=404, detail="项目不存在")
    return project


@app.post("/api/projects/{project_id}/copy", response_model=dict)
def api_copy_project(
    project_id: str,
    payload: ProjectCopyRequest,
    user: AuthUser = Depends(require_user),
) -> dict[str, Any]:
    try:
        project = copy_project(project_id, user.id, payload.name, payload.description)
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    if project is None:
        raise HTTPException(status_code=404, detail="项目不存在或无权访问")
    return project


@app.get("/api/modules")
def api_list_modules(
    scope: str = "all",
    projectId: str | None = None,
    user: AuthUser = Depends(require_user),
) -> list[dict[str, Any]]:
    if scope not in {"all", "mine", "shared"}:
        scope = "all"
    return list_modules(user.id, scope, projectId)


@app.post("/api/modules/import")
def api_import_modules(
    payload: ModuleImportRequest,
    projectId: str | None = None,
    user: AuthUser = Depends(require_user),
) -> list[dict[str, Any]]:
    try:
        return import_modules(user.id, payload.modules, projectId)
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc


@app.post("/api/modules", response_model=dict)
def api_create_module(
    payload: ModuleContent,
    projectId: str | None = None,
    user: AuthUser = Depends(require_user),
) -> dict[str, Any]:
    try:
        return create_module(user.id, payload, projectId)
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc


@app.get("/api/modules/{module_id}", response_model=dict)
def api_get_module(module_id: str, user: AuthUser = Depends(require_user)) -> dict[str, Any]:
    module = get_module(module_id, user.id)
    if module is None:
        raise HTTPException(status_code=404, detail="模块不存在或无权访问")
    return module


@app.put("/api/modules/{module_id}", response_model=dict)
def api_update_module(
    module_id: str,
    payload: ModuleContent,
    user: AuthUser = Depends(require_user),
) -> dict[str, Any]:
    try:
        module = update_module(module_id, user.id, payload)
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    if module is None:
        raise HTTPException(status_code=404, detail="模块不存在")
    return module


@app.delete("/api/modules/{module_id}")
def api_delete_module(module_id: str, user: AuthUser = Depends(require_user)) -> dict[str, bool]:
    try:
        deleted = delete_module(module_id, user.id)
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    if not deleted:
        raise HTTPException(status_code=404, detail="模块不存在")
    return {"deleted": True}


@app.post("/api/modules/{module_id}/duplicate", response_model=dict)
def api_duplicate_module(
    module_id: str,
    projectId: str | None = None,
    user: AuthUser = Depends(require_user),
) -> dict[str, Any]:
    try:
        module = duplicate_module(module_id, user.id, projectId)
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    if module is None:
        raise HTTPException(status_code=404, detail="模块不存在或无权访问")
    return module


@app.post("/api/modules/{module_id}/share", response_model=dict)
def api_share_module(
    module_id: str,
    payload: ShareRequest,
    user: AuthUser = Depends(require_user),
) -> dict[str, Any]:
    try:
        module = share_module(module_id, user.id, payload.shared)
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    if module is None:
        raise HTTPException(status_code=404, detail="模块不存在")
    return module


@app.get("/api/chips")
def api_list_chips(
    scope: str = "all",
    projectId: str | None = None,
    user: AuthUser = Depends(require_user),
) -> list[dict[str, Any]]:
    if scope not in {"all", "mine", "shared"}:
        scope = "all"
    return list_chips(user.id, scope, projectId)


@app.post("/api/chips/import")
def api_import_chips(
    payload: ChipImportRequest,
    projectId: str | None = None,
    user: AuthUser = Depends(require_user),
) -> list[dict[str, Any]]:
    try:
        return import_chip_bundle(user.id, payload.chips, payload.modules, projectId)
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc


@app.post("/api/chips", response_model=dict)
def api_create_chip(
    payload: ChipContent,
    projectId: str | None = None,
    user: AuthUser = Depends(require_user),
) -> dict[str, Any]:
    try:
        return create_chip(user.id, payload, projectId)
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc


@app.get("/api/chips/{chip_id}", response_model=dict)
def api_get_chip(chip_id: str, user: AuthUser = Depends(require_user)) -> dict[str, Any]:
    chip = get_chip(chip_id, user.id)
    if chip is None:
        raise HTTPException(status_code=404, detail="Chip 不存在或无权访问")
    return chip


@app.put("/api/chips/{chip_id}", response_model=dict)
def api_update_chip(
    chip_id: str,
    payload: ChipContent,
    user: AuthUser = Depends(require_user),
) -> dict[str, Any]:
    try:
        chip = update_chip(chip_id, user.id, payload)
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    if chip is None:
        raise HTTPException(status_code=404, detail="Chip 不存在")
    return chip


@app.delete("/api/chips/{chip_id}")
def api_delete_chip(chip_id: str, user: AuthUser = Depends(require_user)) -> dict[str, bool]:
    try:
        deleted = delete_chip(chip_id, user.id)
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    if not deleted:
        raise HTTPException(status_code=404, detail="Chip 不存在")
    return {"deleted": True}


@app.post("/api/chips/{chip_id}/duplicate", response_model=dict)
def api_duplicate_chip(
    chip_id: str,
    projectId: str | None = None,
    user: AuthUser = Depends(require_user),
) -> dict[str, Any]:
    try:
        chip = duplicate_chip(chip_id, user.id, projectId)
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    if chip is None:
        raise HTTPException(status_code=404, detail="Chip 不存在或无权访问")
    return chip


@app.post("/api/chips/{chip_id}/share", response_model=dict)
def api_share_chip(
    chip_id: str,
    payload: ShareRequest,
    user: AuthUser = Depends(require_user),
) -> dict[str, Any]:
    try:
        chip = share_chip(chip_id, user.id, payload.shared)
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    if chip is None:
        raise HTTPException(status_code=404, detail="Chip 不存在")
    return chip


@app.get("/api/config/base")
def api_get_base_config(user: AuthUser = Depends(require_user)) -> dict[str, Any]:
    return get_base_config(user.id)


@app.post("/api/config/base/{kind}", response_model=dict)
def api_create_config_option(
    kind: ConfigKind,
    payload: ConfigOptionContent,
    user: AuthUser = Depends(require_admin),
) -> dict[str, Any]:
    try:
        return create_config_option(user.id, kind, payload)
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc


@app.put("/api/config/base/{kind}/{option_id}", response_model=dict)
def api_update_config_option(
    kind: ConfigKind,
    option_id: str,
    payload: ConfigOptionContent,
    user: AuthUser = Depends(require_admin),
) -> dict[str, Any]:
    try:
        option = update_config_option(option_id, user.id, kind, payload)
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    if option is None:
        raise HTTPException(status_code=404, detail="配置项不存在")
    return option


@app.delete("/api/config/base/{kind}/{option_id}")
def api_delete_config_option(
    kind: ConfigKind,
    option_id: str,
    user: AuthUser = Depends(require_admin),
) -> dict[str, bool]:
    try:
        deleted = delete_config_option(option_id, user.id)
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    if not deleted:
        raise HTTPException(status_code=404, detail="配置项不存在")
    return {"deleted": True}


@app.get("/api/config/keys")
def api_list_keys(user: AuthUser = Depends(require_user)) -> list[dict[str, Any]]:
    return list_property_keys(user.id)


@app.post("/api/config/keys", response_model=dict)
def api_create_key(
    payload: PropertyKeyContent,
    user: AuthUser = Depends(require_admin),
) -> dict[str, Any]:
    try:
        return create_property_key(user.id, payload)
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc


@app.put("/api/config/keys/{key_id}", response_model=dict)
def api_update_key(
    key_id: str,
    payload: PropertyKeyContent,
    user: AuthUser = Depends(require_admin),
) -> dict[str, Any]:
    try:
        key = update_property_key(key_id, user.id, payload)
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    if key is None:
        raise HTTPException(status_code=404, detail="字段不存在")
    return key


@app.delete("/api/config/keys/{key_id}")
def api_delete_key(key_id: str, user: AuthUser = Depends(require_user)) -> dict[str, bool]:
    if user.role != "admin":
        raise HTTPException(status_code=403, detail="需要管理员权限")
    try:
        deleted = delete_property_key(key_id, user.id)
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    if not deleted:
        raise HTTPException(status_code=404, detail="字段不存在")
    return {"deleted": True}


@app.post("/api/sample")
def api_sample(
    projectId: str | None = None,
    user: AuthUser = Depends(require_user),
) -> dict[str, Any]:
    module_count, chip_count = count_owned(user.id, projectId)
    if module_count or chip_count:
        raise HTTPException(status_code=409, detail="请先清空当前项目的模块和 Chip，再载入示例")
    try:
        modules, chip = seed_sample(user.id, projectId)
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    return {"modules": modules, "chip": chip}


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    uvicorn.run("server.main:app", host=HOST, port=PORT, reload=False)
