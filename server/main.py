from __future__ import annotations

import json
import shutil
import sqlite3
import tempfile
from contextlib import asynccontextmanager, closing
from datetime import datetime
from pathlib import Path

import uvicorn
from fastapi import FastAPI, Header, HTTPException
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles
from starlette.background import BackgroundTask

from .config import APP_VERSION, DB_PATH, PUBLIC_DIR, VENDOR_DIR
from .db import (
    connect,
    create_project,
    delete_shared_component,
    duplicate_active_project,
    get_active_project_id,
    init_db,
    list_projects,
    list_shared_components,
    load_snapshot,
    remap_snapshot_ids,
    save_snapshot,
    set_active_project_id,
    upsert_shared_component,
)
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
    yield


app = FastAPI(title="Struct.Z API", version=APP_VERSION, lifespan=lifespan)


class NoCacheStaticFiles(StaticFiles):
    async def get_response(self, path: str, scope):
        response = await super().get_response(path, scope)
        if path.endswith((".html", ".js", ".css")) or path in {"", "index.html"}:
            response.headers["Cache-Control"] = "no-cache"
        return response


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok", "database": str(DB_PATH)}


@app.get("/api/project", response_model=ProjectSnapshot)
def get_project() -> ProjectSnapshot:
    return load_snapshot()


@app.put("/api/project", response_model=ProjectSnapshot)
def put_project(snapshot: ProjectSnapshot) -> ProjectSnapshot:
    return save_snapshot(snapshot, get_active_project_id())


@app.post("/api/project/import", response_model=ProjectSnapshot)
def import_project(snapshot: ProjectSnapshot) -> ProjectSnapshot:
    return save_snapshot(remap_snapshot_ids(snapshot), get_active_project_id())


@app.get("/api/projects", response_model=ProjectList)
def get_projects() -> ProjectList:
    return list_projects()


@app.post("/api/projects", response_model=ProjectSnapshot)
def create_new_project(payload: ProjectNameRequest) -> ProjectSnapshot:
    return create_project(payload.name)


@app.post("/api/projects/duplicate", response_model=ProjectSnapshot)
def duplicate_project(payload: ProjectNameRequest) -> ProjectSnapshot:
    return duplicate_active_project(payload.name)


@app.post("/api/projects/{project_id}/activate", response_model=ProjectSnapshot)
def activate_project(project_id: str) -> ProjectSnapshot:
    try:
        return set_active_project_id(project_id)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.get("/api/shared-components", response_model=SharedComponentList)
def get_shared_components(
    owner_key: str = Header(default="", alias="X-Structz-Owner-Key"),
) -> SharedComponentList:
    return SharedComponentList(components=list_shared_components(owner_key))


@app.post("/api/shared-components", response_model=SharedComponent)
def save_shared_component(
    payload: SharedComponentInput,
    owner_key: str = Header(default="", alias="X-Structz-Owner-Key"),
) -> SharedComponent:
    try:
        return upsert_shared_component(payload, owner_key, payload.ownerName)
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.delete("/api/shared-components/{component_id}")
def remove_shared_component(
    component_id: str,
    owner_key: str = Header(default="", alias="X-Structz-Owner-Key"),
) -> dict[str, bool]:
    try:
        delete_shared_component(component_id, owner_key)
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {"deleted": True}


@app.get("/api/project/export")
def export_project() -> Response:
    snapshot = load_snapshot()
    filename = datetime.now().strftime("struct-z-%Y%m%d-%H%M.json")
    content = json.dumps(snapshot.model_dump(), ensure_ascii=False, indent=2)
    return Response(
        content=content,
        media_type="application/json",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@app.get("/api/project/export/names.pptx")
def export_structure_names() -> FileResponse:
    try:
        path, work_dir = create_names_pptx(load_snapshot())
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
def export_stack_views(payload: StackViewsPayload) -> FileResponse:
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


@app.post("/api/project/reset", response_model=ProjectSnapshot)
def reset_project() -> ProjectSnapshot:
    snapshot = empty_snapshot()
    return save_snapshot(snapshot, get_active_project_id())


@app.post("/api/project/sample", response_model=ProjectSnapshot)
def load_sample() -> ProjectSnapshot:
    return save_snapshot(remap_snapshot_ids(sample_snapshot()), get_active_project_id())


@app.get("/api/database")
def download_database() -> FileResponse:
    if not DB_PATH.exists():
        raise HTTPException(status_code=404, detail="数据库尚未创建")

    temp = tempfile.NamedTemporaryFile(prefix="struct-z-", suffix=".db", delete=False)
    temp_path = Path(temp.name)
    temp.close()
    with closing(connect()) as source, closing(sqlite3.connect(temp_path)) as destination:
        source.backup(destination)

    return FileResponse(
        temp_path,
        media_type="application/vnd.sqlite3",
        filename=f"struct-z-{datetime.now().strftime('%Y%m%d-%H%M')}.db",
        background=BackgroundTask(temp_path.unlink, missing_ok=True),
    )


app.mount("/vendor", StaticFiles(directory=VENDOR_DIR), name="vendor")
app.mount("/", NoCacheStaticFiles(directory=PUBLIC_DIR, html=True), name="public")


if __name__ == "__main__":
    uvicorn.run("server.main:app", host="127.0.0.1", port=8000, reload=False)
