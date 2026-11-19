from __future__ import annotations

from fastapi import APIRouter, Depends, Request, Response
from fastapi.concurrency import run_in_threadpool

from app.api.deps import get_analyses, prediction_slot
from app.config import Settings, get_settings
from app.schemas.request import SamplePredictRequest
from app.schemas.response import AnalysisResponse, SampleInfo
from app.services.analysis_service import AnalysisService
from app.services.sample_service import SampleService

router = APIRouter(tags=["samples"])


def get_samples(request: Request) -> SampleService:
    return request.app.state.samples


@router.get("/samples", response_model=list[SampleInfo])
def list_samples(samples: SampleService = Depends(get_samples)) -> list[dict]:
    return samples.list()


@router.get("/samples/{sample_id}/{asset}")
def sample_asset(
    sample_id: str, asset: str, samples: SampleService = Depends(get_samples)
) -> Response:
    path = samples.asset_path(sample_id, asset)
    return Response(
        path.read_bytes(), media_type="image/png", headers={"Cache-Control": "public, max-age=3600"}
    )


@router.post("/predict/sample", response_model=AnalysisResponse, summary="Analyze a bundled sample")
async def predict_sample(
    body: SamplePredictRequest,
    request: Request,
    settings: Settings = Depends(get_settings),
    samples: SampleService = Depends(get_samples),
    analyses: AnalysisService = Depends(get_analyses),
) -> AnalysisResponse:
    analyses.models.require()
    raw, entry, gt = await run_in_threadpool(samples.read, body.sample_id)

    def work() -> str:
        return analyses.run(
            raw,
            source="sample",
            filename=f"{entry['id']}.tif",
            extra={
                "sample_id": entry["id"],
                "sensor": entry["satellite"],
                "band_map": [1, 2, 3, 4],
                "warnings": [],
            },
            ground_truth_png=gt,
        )

    async with prediction_slot(request, settings):
        analysis_id = await run_in_threadpool(work)
    return AnalysisResponse(**analyses.result(analyses.load(analysis_id), body.threshold))
