from fastapi import APIRouter

from app.api import exports, health, model, performance, prediction, samples

api_router = APIRouter(prefix="/api/v1")
for module in (health, model, samples, prediction, exports, performance):
    api_router.include_router(module.router)
