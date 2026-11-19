from fastapi import APIRouter, Depends

from app.api.deps import get_models
from app.schemas.response import ModelInfoResponse
from app.services.analysis_service import MODEL_NAME
from app.services.model_service import ModelService

router = APIRouter(tags=["model"])


@router.get("/model/info", response_model=ModelInfoResponse)
def model_info(models: ModelService = Depends(get_models)) -> ModelInfoResponse:
    loaded = models.require()  # 503 with the reason when not ready
    return ModelInfoResponse(
        state=models.status.state, model_name=MODEL_NAME, device=models.device, **loaded.info()
    )
