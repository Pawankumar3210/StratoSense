from fastapi import APIRouter, Depends, Request, Response

from app.schemas.response import PerformanceResponse
from app.services.performance_service import PerformanceService
from app.utils.errors import ApiProblem

router = APIRouter(tags=["performance"])


def get_performance(request: Request) -> PerformanceService:
    return request.app.state.performance


@router.get("/performance", response_model=PerformanceResponse)
def performance(svc: PerformanceService = Depends(get_performance)) -> dict:
    return svc.summary()


@router.get("/performance/figures/{name}")
def figure(name: str, svc: PerformanceService = Depends(get_performance)) -> Response:
    path = svc.figure_path(name)
    if path is None:
        raise ApiProblem(404, "Figure not available.")
    return Response(
        path.read_bytes(), media_type="image/png", headers={"Cache-Control": "public, max-age=300"}
    )
