import type {
  AnalysisResponse,
  HealthResponse,
  ModelInfo,
  PerformanceResponse,
  PredictUploadBody,
  ReadyResponse,
  SampleInfo,
  UploadResponse,
} from "@/types/api";

/** Raised for network failures, misconfiguration and unexpected HTTP responses. */
export class ApiError extends Error {
  readonly status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

/**
 * Resolve the backend base URL. Production builds must set VITE_API_BASE_URL; the localhost
 * fallback exists only in development builds and is removed from production bundles.
 */
export function getApiBaseUrl(): string {
  const configured = import.meta.env.VITE_API_BASE_URL?.trim();
  if (configured) return configured.replace(/\/+$/, "");
  if (import.meta.env.DEV) return "http://localhost:8000";
  throw new ApiError("VITE_API_BASE_URL is not configured for this build.");
}

/** Absolute URL for an API path such as `/api/v1/analyses/<id>/images/mask`. */
export function absoluteUrl(path: string, params?: Record<string, string | number | undefined>): string {
  const url = `${getApiBaseUrl()}${path}`;
  const query = Object.entries(params ?? {})
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join("&");
  return query ? `${url}?${query}` : url;
}

async function request(path: string, init?: RequestInit): Promise<Response> {
  const url = `${getApiBaseUrl()}/api/v1${path}`;
  try {
    return await fetch(url, init);
  } catch {
    throw new ApiError("Could not reach the StratoSense API.");
  }
}

async function errorFrom(response: Response): Promise<ApiError> {
  let message = `Request failed (${response.status}).`;
  try {
    const body = (await response.json()) as { detail?: unknown };
    if (typeof body.detail === "string") message = body.detail;
    else if (Array.isArray(body.detail)) {
      message = body.detail.map((d: { msg?: string }) => d.msg ?? "Invalid request").join("; ");
    }
  } catch {
    /* keep the generic message */
  }
  return new ApiError(message, response.status);
}

async function readJson<T>(response: Response): Promise<T> {
  try {
    return (await response.json()) as T;
  } catch {
    throw new ApiError("The API returned an unreadable response.", response.status);
  }
}

async function getJson<T>(path: string): Promise<T> {
  const response = await request(path);
  if (!response.ok) throw await errorFrom(response);
  return readJson<T>(response);
}

async function postJson<T>(path: string, body: unknown): Promise<T> {
  const response = await request(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw await errorFrom(response);
  return readJson<T>(response);
}

export async function getHealth(): Promise<HealthResponse> {
  const response = await request("/health");
  if (!response.ok) throw new ApiError(`Health check failed (${response.status}).`, response.status);
  return readJson<HealthResponse>(response);
}

/** `/ready` answers 503 with a JSON body when the model is not loaded; that body is data, not an error. */
export async function getReady(): Promise<ReadyResponse> {
  const response = await request("/ready");
  if (response.ok || response.status === 503) return readJson<ReadyResponse>(response);
  throw new ApiError(`Readiness check failed (${response.status}).`, response.status);
}

export const getModelInfo = () => getJson<ModelInfo>("/model/info");
export const getSamples = () => getJson<SampleInfo[]>("/samples");
export const getPerformance = () => getJson<PerformanceResponse>("/performance");

export function getAnalysis(id: string, threshold?: number): Promise<AnalysisResponse> {
  const q = threshold === undefined ? "" : `?threshold=${threshold}`;
  return getJson<AnalysisResponse>(`/analyses/${id}${q}`);
}

export async function uploadGeotiff(file: File): Promise<UploadResponse> {
  const form = new FormData();
  form.append("file", file);
  const response = await request("/uploads", { method: "POST", body: form });
  if (!response.ok) throw await errorFrom(response);
  return readJson<UploadResponse>(response);
}

export const predictUpload = (body: PredictUploadBody) => postJson<AnalysisResponse>("/predict", body);
export const predictSample = (sample_id: string, threshold?: number) =>
  postJson<AnalysisResponse>("/predict/sample", { sample_id, threshold });

export const previewUrl = (uploadId: string, bands: number[]) =>
  absoluteUrl(`/api/v1/uploads/${uploadId}/preview`, { bands: bands.join(",") });

export type ExportType = "mask" | "probability" | "comparison" | "report_json" | "report_csv";
export const exportUrl = (analysisId: string, type: ExportType, threshold: number) =>
  absoluteUrl(`/api/v1/exports/${analysisId}/${type}`, { threshold });
