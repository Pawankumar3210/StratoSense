from __future__ import annotations

from fastapi import APIRouter, Depends, Query, Response
from fastapi.concurrency import run_in_threadpool

from app.api.deps import get_analyses
from app.services.analysis_service import AnalysisService
from app.services.export_service import build_export

router = APIRouter(tags=["exports"])


@router.get("/exports/{analysis_id}/{export_type}", summary="Download a generated export")
async def download_export(
    analysis_id: str,
    export_type: str,
    threshold: float | None = Query(None, gt=0.0, lt=1.0),
    analyses: AnalysisService = Depends(get_analyses),
) -> Response:
    data = analyses.load(analysis_id)
    body, media, filename = await run_in_threadpool(
        build_export, analyses, data, export_type, threshold
    )
    return Response(
        body,
        media_type=media,
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Cache-Control": "no-store",
        },
    )
