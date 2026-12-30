from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, PlainTextResponse

from .config import get_settings
from .nlm_errors import LOGIN_EXPIRED_DETAIL, is_login_expired
from .routers import (
    artifacts,
    diagrams,
    free_forms,
    library,
    library_notebooks,
    notebooks,
    stats,
)


@asynccontextmanager
async def lifespan(app: FastAPI):
    s = get_settings()
    # Validate connections on startup
    from .database import get_supabase
    from .storage import get_r2

    get_supabase()
    get_r2()
    yield


def create_app() -> FastAPI:
    app = FastAPI(
        title="Research Portal API",
        version="0.1.0",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.include_router(notebooks.router)
    app.include_router(artifacts.router)
    app.include_router(library.router)
    app.include_router(library_notebooks.router)
    app.include_router(free_forms.router)
    app.include_router(diagrams.router)
    app.include_router(stats.router)

    @app.exception_handler(Exception)
    async def nlm_login_expired_handler(request: Request, exc: Exception):
        # NotebookLM calls that aren't wrapped in their own try/except (e.g. the
        # live source list) still get a readable "login expired" 503. Anything
        # else keeps FastAPI's default 500.
        if is_login_expired(exc):
            return JSONResponse(status_code=503, content={"detail": LOGIN_EXPIRED_DETAIL})
        return PlainTextResponse("Internal Server Error", status_code=500)

    @app.get("/api/health")
    async def health():
        return {"status": "ok"}

    return app


app = create_app()
