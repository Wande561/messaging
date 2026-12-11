from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import Depends, FastAPI, HTTPException, Request, Response
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.cors import CORSMiddleware
from starlette.middleware.base import RequestResponseEndpoint
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db.session import get_db
from app.api.attachments import router as attachments_router
from app.api.auth import router as auth_router
from app.api.conversations import router as conversations_router
from app.api.crews import router as crews_router
from app.api.dashboard import router as dashboard_router
from app.api.discover import router as discover_router
from app.api.push import router as push_router
from app.api.statuses import router as statuses_router
from app.api.users import router as users_router
from app.api.wallet import router as wallet_router
from app.api.ws import router as ws_router
from app.realtime import manager


settings = get_settings()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    manager.start_heartbeat()
    try:
        yield
    finally:
        await manager.stop_heartbeat()


app = FastAPI(title=settings.app_name, version="0.1.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.frontend_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "X-CSRF-Token"],
)
app.include_router(auth_router)
app.include_router(attachments_router)
app.include_router(users_router)
app.include_router(discover_router)
app.include_router(dashboard_router)
app.include_router(wallet_router)
app.include_router(conversations_router)
app.include_router(crews_router)
app.include_router(statuses_router)
app.include_router(push_router)
app.include_router(ws_router)


@app.middleware("http")
async def prevent_auth_response_caching(request: Request, call_next: RequestResponseEndpoint) -> Response:
    response = await call_next(request)
    if request.url.path.startswith("/api/auth/"):
        response.headers["Cache-Control"] = "no-store"
    return response


@app.get("/health", tags=["health"])
def health_check(db: Session = Depends(get_db)) -> dict[str, str]:
    try:
        db.execute(text("SELECT 1"))
    except SQLAlchemyError as exc:
        raise HTTPException(status_code=503, detail="Database unavailable") from exc
    return {"status": "ok", "database": "ok"}


# Serve the built SPA from the same origin as the API in production. This keeps
# session cookies, CORS and WebSockets simple and reliable.
frontend_dist = Path(settings.frontend_dist).resolve() if settings.frontend_dist else None
if frontend_dist and frontend_dist.is_dir():
    assets_dir = frontend_dist / "assets"
    if assets_dir.is_dir():
        app.mount("/assets", StaticFiles(directory=assets_dir), name="assets")

    @app.get("/{full_path:path}", include_in_schema=False)
    def serve_frontend(full_path: str) -> FileResponse:
        if full_path == "api" or full_path.startswith("api/") or full_path in {"docs", "redoc", "openapi.json"}:
            raise HTTPException(status_code=404, detail="Not found")
        candidate = (frontend_dist / full_path).resolve()
        if frontend_dist in candidate.parents and candidate.is_file():
            return FileResponse(candidate)
        return FileResponse(frontend_dist / "index.html", headers={"Cache-Control": "no-cache"})

