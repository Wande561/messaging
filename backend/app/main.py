from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, HTTPException, Request, Response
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
from app.api.dashboard import router as dashboard_router
from app.api.discover import router as discover_router
from app.api.push import router as push_router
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
    allow_methods=["GET", "POST", "PATCH", "PUT", "OPTIONS"],
    allow_headers=["Content-Type", "X-CSRF-Token"],
)
app.include_router(auth_router)
app.include_router(attachments_router)
app.include_router(users_router)
app.include_router(discover_router)
app.include_router(dashboard_router)
app.include_router(wallet_router)
app.include_router(conversations_router)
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

