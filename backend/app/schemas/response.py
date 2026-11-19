"""Pydantic response models for the public API."""

from __future__ import annotations

from typing import Any

from pydantic import BaseModel, ConfigDict


class _Base(BaseModel):
    model_config = ConfigDict(protected_namespaces=())


class HealthResponse(_Base):
    status: str
    service: str
    version: str
    environment: str


class ReadyResponse(_Base):
    """Readiness means a *real trained model is loaded*; nothing is ever simulated."""

    ready: bool
    state: str  # loading | ready | unavailable | failed
    model_loaded: bool
    model_version: str | None = None
    device: str | None = None
    reason: str | None = None


class ErrorResponse(_Base):
    detail: str


class ModelInfoResponse(_Base):
    state: str
    model_name: str
    model_version: str
    device: str
    architecture: dict[str, Any]
    input_bands: list[str]
    input_size: int
    threshold: float
    best_val_score: float | None
    training_config: dict[str, Any]
    dataset: dict[str, Any]
    normalization: dict[str, Any]


class SampleInfo(_Base):
    id: str
    name: str
    scene_id: str
    patch_name: str
    satellite: str
    width: int
    height: int
    bands: list[str]
    split_note: str
    reference_cloud_percent: float | None = None
    preview_url: str
    ground_truth_url: str | None = None


class UploadResponse(_Base):
    upload_id: str
    filename: str
    width: int
    height: int
    band_count: int
    dtypes: list[str]
    band_descriptions: list[str | None]
    nodata: float | None
    crs: str | None
    pixel_size: list[float] | None
    sensor: str | None
    suggested_band_map: list[int] | None
    band_map_source: str
    band_order: list[str]
    warnings: list[str]
    expires_at: str


class Coverage(_Base):
    valid_pixels: int
    cloud_pixels: int
    cloud_percent: float
    clear_percent: float


class AnalysisResponse(_Base):
    analysis_id: str
    source: str
    filename: str
    width: int
    height: int
    sensor: str | None = None
    crs: str | None = None
    nodata: float | None = None
    band_map: list[int] | None = None
    warnings: list[str] = []
    model_name: str
    model_version: str
    device: str
    threshold: float
    default_threshold: float
    coverage: Coverage
    processing_time_seconds: float
    created_at: str
    expires_at: str
    has_ground_truth: bool
    image_urls: dict[str, str]
    disclaimer: str
    sample_id: str | None = None


class PerformanceResponse(_Base):
    available: bool
    reason: str | None
    metrics: dict[str, Any] | None
    history: list[dict[str, Any]] | None
    rgb_comparison: dict[str, Any] | None
    figures: list[dict[str, str]]
