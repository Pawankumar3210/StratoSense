from __future__ import annotations

import asyncio
from contextlib import asynccontextmanager

from fastapi import Request

from app.config import Settings
from app.services.analysis_service import AnalysisService
from app.services.model_service import ModelService
from app.utils.errors import ApiProblem
from app.utils.file_manager import TempStore


def get_models(request: Request) -> ModelService:
    return request.app.state.models


def get_analyses(request: Request) -> AnalysisService:
    return request.app.state.analyses


def get_store(request: Request) -> TempStore:
    return request.app.state.store


@asynccontextmanager
async def prediction_slot(request: Request, settings: Settings):
    """Limit concurrent model runs to protect the host; queued requests time out with 503."""
    sem: asyncio.Semaphore = request.app.state.predict_semaphore
    if sem.locked():  # all slots taken: queue, but not forever
        try:
            await asyncio.wait_for(sem.acquire(), timeout=settings.queue_timeout_seconds)
        except TimeoutError as exc:
            raise ApiProblem(
                503, "The server is busy with other analyses. Please try again shortly."
            ) from exc
    else:
        await sem.acquire()  # free slot: completes without suspending, no race
    try:
        yield
    finally:
        sem.release()
