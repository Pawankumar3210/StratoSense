"""FastAPI application factory. Run with a single worker (state lives in this process)."""

from __future__ import annotations

import asyncio
import contextlib
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app import __version__
from app.api.routes import api_router
from app.config import Settings, get_settings
from app.services.analysis_service import AnalysisService
from app.services.model_service import ModelService
from app.services.performance_service import PerformanceService
from app.services.sample_service import SampleService
from app.utils.file_manager import TempStore

logger = logging.getLogger("stratosense")


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or get_settings()

    store = TempStore(
        settings.temp_dir, settings.result_ttl_minutes * 60, settings.max_stored_analyses
    )
    models = ModelService(settings)

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        loop = asyncio.get_running_loop()
        loader = loop.run_in_executor(None, models.load)  # never blocks startup or /health

        async def janitor() -> None:
            while True:
                await asyncio.sleep(60)
                store.cleanup_expired()

        task = asyncio.create_task(janitor())
        yield
        task.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await task
        loader.cancel()

    app = FastAPI(
        title="StratoSense API",
        version=__version__,
        description="Deep-learning cloud segmentation for four-band Landsat 8 imagery.",
        lifespan=lifespan,
    )
    app.state.models = models
    app.state.store = store
    app.state.analyses = AnalysisService(settings, models, store)
    app.state.samples = SampleService(settings)
    app.state.performance = PerformanceService(settings)
    app.state.predict_semaphore = asyncio.Semaphore(settings.max_concurrent_predictions)

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["*"],
        allow_credentials=False,
        expose_headers=["Content-Disposition"],
    )

    @app.exception_handler(Exception)
    async def unhandled(request: Request, exc: Exception) -> JSONResponse:
        logger.exception("Unhandled error on %s %s", request.method, request.url.path)
        return JSONResponse(status_code=500, content={"detail": "Internal server error."})

    app.dependency_overrides[get_settings] = lambda: settings
    app.include_router(api_router)
    return app


app = create_app()
