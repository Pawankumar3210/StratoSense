/** Mirrors backend/app/schemas/response.py. Keep in sync. */

export interface HealthResponse {
  status: string;
  service: string;
  version: string;
  environment: string;
}

export type ModelState = "loading" | "ready" | "unavailable" | "failed";

export interface ReadyResponse {
  ready: boolean;
  state: ModelState;
  model_loaded: boolean;
  model_version: string | null;
  device: string | null;
  reason: string | null;
}

export interface ModelInfo {
  state: ModelState;
  model_name: string;
  model_version: string;
  device: string;
  architecture: { name: string; in_channels: number; out_channels: number; encoder_filters: number[]; bottleneck_filters: number };
  input_bands: string[];
  input_size: number;
  threshold: number;
  best_val_score: number | null;
  training_config: Record<string, unknown>;
  dataset: Record<string, unknown>;
}

export interface SampleInfo {
  id: string;
  name: string;
  scene_id: string;
  patch_name: string;
  satellite: string;
  width: number;
  height: number;
  bands: string[];
  split_note: string;
  reference_cloud_percent: number | null;
  preview_url: string;
  ground_truth_url: string | null;
}

export interface UploadResponse {
  upload_id: string;
  filename: string;
  width: number;
  height: number;
  band_count: number;
  dtypes: string[];
  band_descriptions: (string | null)[];
  nodata: number | null;
  crs: string | null;
  pixel_size: number[] | null;
  sensor: string | null;
  suggested_band_map: number[] | null;
  band_map_source: "metadata" | "unspecified";
  band_order: string[];
  warnings: string[];
  expires_at: string;
}

export interface Coverage {
  valid_pixels: number;
  cloud_pixels: number;
  cloud_percent: number;
  clear_percent: number;
}

export interface AnalysisResponse {
  analysis_id: string;
  source: "upload" | "sample";
  filename: string;
  width: number;
  height: number;
  sensor: string | null;
  crs: string | null;
  nodata: number | null;
  band_map: number[] | null;
  warnings: string[];
  model_name: string;
  model_version: string;
  device: string;
  threshold: number;
  default_threshold: number;
  coverage: Coverage;
  processing_time_seconds: number;
  created_at: string;
  expires_at: string;
  has_ground_truth: boolean;
  image_urls: Record<string, string>;
  disclaimer: string;
  sample_id: string | null;
}

export type MetricKey = "iou" | "dice" | "precision" | "recall" | "pixel_accuracy";
export const METRIC_KEYS: MetricKey[] = ["iou", "dice", "precision", "recall", "pixel_accuracy"];
export type MetricValues = Record<MetricKey, number | null>;

export interface SceneRow extends MetricValues {
  scene_id: string;
  tp: number;
  fp: number;
  fn: number;
  tn: number;
}

export interface ProtocolMetrics {
  scenes: SceneRow[];
  scene_average: MetricValues;
  scenes_counted_per_metric: Record<MetricKey, number>;
  pooled_counts: { tp: number; fp: number; fn: number; tn: number };
  pooled_metrics: MetricValues;
}

export interface EvalMetrics {
  model_version: string;
  input_bands: string[];
  threshold: number;
  threshold_source: string;
  n_scenes: number;
  evaluated_utc: string;
  training_seconds: number | null;
  best_val_iou: number | null;
  protocol_notes: Record<string, string>;
  official_all_pixels: ProtocolMetrics;
  valid_pixels: ProtocolMetrics;
}

export interface HistoryEntry {
  epoch: number;
  train_loss: number;
  val_loss: number;
  val_iou: number;
  lr: number;
  epoch_seconds: number;
}

export interface RgbComparison {
  rgb: MetricValues;
  rgb_nir: MetricValues;
  delta_rgbnir_minus_rgb: MetricValues;
  conclusion: string;
  training_seconds: { rgb: number | null; rgb_nir: number | null };
}

export interface PerformanceResponse {
  available: boolean;
  reason: string | null;
  metrics: EvalMetrics | null;
  history: HistoryEntry[] | null;
  rgb_comparison: RgbComparison | null;
  figures: { name: string; url: string }[];
}

export interface PredictUploadBody {
  upload_id: string;
  band_map: number[];
  confirm_band_order: boolean;
  threshold?: number;
}
