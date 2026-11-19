from __future__ import annotations

from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse

from app import __version__
from app.api.deps import get_models
from app.config import Settings, get_settings
from app.schemas.response import HealthResponse, ReadyResponse
from app.services.model_service import ModelService

router = APIRouter(tags=["health"])


@router.get("/health", response_model=HealthResponse, summary="Liveness check")
def health(settings: Settings = Depends(get_settings)) -> HealthResponse:
    return HealthResponse(
        status="ok", service="stratosense-api", version=__version__, environment=settings.app_env
    )


@router.get(
    "/ready",
    response_model=ReadyResponse,
    responses={503: {"model": ReadyResponse, "description": "Model not ready"}},
    summary="Readiness check (true only when a real trained model is loaded)",
)
def ready(models: ModelService = Depends(get_models)):
    st = models.status
    body = ReadyResponse(
        ready=st.ready,
        state=st.state,
        model_loaded=models.loaded is not None,
        model_version=models.loaded.model_version if models.loaded else None,
        device=st.device,
        reason=st.reason,
    )
    return body if st.ready else JSONResponse(status_code=503, content=body.model_dump())
