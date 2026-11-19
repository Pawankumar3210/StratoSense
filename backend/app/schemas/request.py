from __future__ import annotations

from pydantic import BaseModel, Field


class PredictRequest(BaseModel):
    upload_id: str = Field(min_length=32, max_length=32)
    # 1-based band numbers in the uploaded file for [red, green, blue, near-infrared].
    band_map: list[int] = Field(min_length=4, max_length=4)
    confirm_band_order: bool = False
    threshold: float | None = Field(default=None, gt=0.0, lt=1.0)


class SamplePredictRequest(BaseModel):
    sample_id: str = Field(min_length=1, max_length=64)
    threshold: float | None = Field(default=None, gt=0.0, lt=1.0)
