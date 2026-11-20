import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { vi } from "vitest";
import App from "@/App";
import { ApiStatusProvider } from "@/contexts/ApiStatusContext";
import { HistoryProvider } from "@/contexts/HistoryContext";
import { ThemeProvider } from "@/contexts/ThemeContext";
import type { AnalysisResponse, SampleInfo, UploadResponse } from "@/types/api";

export const HEALTH = { status: "ok", service: "stratosense-api", version: "0.1.0", environment: "test" };
export const NOT_READY = {
  ready: false,
  state: "unavailable",
  model_loaded: false,
  model_version: null,
  device: null,
  reason: "No model checkpoint found at 'artifacts/checkpoints/stratosense_unet.pth'.",
};
export const READY = { ready: true, state: "ready", model_loaded: true, model_version: "1.0.0", device: "cpu", reason: null };

export const SAMPLE: SampleInfo = {
  id: "sample-01",
  name: "Patch 3×4 · 12% cloud (reference)",
  scene_id: "LC08_L1TP_000001_20160101_20170101_01_T1",
  patch_name: "patch_1_3_by_4_LC08_L1TP_000001_20160101_20170101_01_T1",
  satellite: "Landsat 8",
  width: 384,
  height: 384,
  bands: ["red", "green", "blue", "nir"],
  split_note: "Patch from a validation scene held out from model training.",
  reference_cloud_percent: 12,
  preview_url: "/api/v1/samples/sample-01/preview",
  ground_truth_url: "/api/v1/samples/sample-01/ground_truth",
};

export function analysis(overrides: Partial<AnalysisResponse> = {}): AnalysisResponse {
  const id = "a".repeat(32);
  return {
    analysis_id: id,
    source: "sample",
    filename: "sample-01.tif",
    width: 384,
    height: 384,
    sensor: "Landsat 8",
    crs: null,
    nodata: null,
    band_map: [1, 2, 3, 4],
    warnings: [],
    model_name: "StratoSense U-Net (4-band)",
    model_version: "1.0.0",
    device: "cpu",
    threshold: 0.5,
    default_threshold: 0.5,
    coverage: { valid_pixels: 100000, cloud_pixels: 25000, cloud_percent: 25, clear_percent: 75 },
    processing_time_seconds: 1.23,
    created_at: "2026-01-01T10:00:00+00:00",
    expires_at: "2026-01-01T10:30:00+00:00",
    has_ground_truth: true,
    image_urls: Object.fromEntries(
      ["rgb", "mask", "cloud_layer", "probability", "overlay", "ground_truth"].map((k) => [k, `/api/v1/analyses/${id}/images/${k}`]),
    ),
    disclaimer: "Cloud coverage values are model predictions, not ground truth.",
    sample_id: "sample-01",
    ...overrides,
  };
}

export const UPLOAD: UploadResponse = {
  upload_id: "b".repeat(32),
  filename: "scene.tif",
  width: 400,
  height: 300,
  band_count: 4,
  dtypes: ["uint16", "uint16", "uint16", "uint16"],
  band_descriptions: [null, null, null, null],
  nodata: null,
  crs: "EPSG:32633",
  pixel_size: [30, 30],
  sensor: null,
  suggested_band_map: null,
  band_map_source: "unspecified",
  band_order: ["red", "green", "blue", "nir"],
  warnings: [],
  expires_at: "2026-01-01T10:30:00+00:00",
};

type Reply = [number, unknown] | ((body: unknown, url: string) => [number, unknown]);

/** Stub fetch. Keys are `"GET /path"`/`"POST /path"` or a bare `/path` (any method); queries are ignored. */
export function stubApi(routes: Record<string, Reply> | "network-error") {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    if (routes === "network-error") throw new TypeError("Failed to fetch");
    const url = String(input);
    const path = url.replace(/^.*\/api\/v1/, "").replace(/\?.*$/, "");
    const method = init?.method ?? "GET";
    const reply = routes[`${method} ${path}`] ?? routes[path];
    if (!reply) return new Response(JSON.stringify({ detail: "Not found" }), { status: 404 });
    let body: unknown;
    if (typeof init?.body === "string") body = JSON.parse(init.body);
    const [status, data] = typeof reply === "function" ? reply(body ?? init?.body, url) : reply;
    return new Response(JSON.stringify(data), { status });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

export const BASE_ROUTES = { "/health": [200, HEALTH] as [number, unknown], "/ready": [200, READY] as [number, unknown] };

/** jsdom never loads images, so make `new Image()` fire onload like a browser would. */
export function stubImageLoading() {
  class FakeImage {
    onload: (() => void) | null = null;
    set src(_: string) {
      setTimeout(() => this.onload?.(), 0);
    }
  }
  vi.stubGlobal("Image", FakeImage);
}

export function stubReducedMotion(reduce: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: reduce && query.includes("reduce"),
    media: query,
    addEventListener() {},
    removeEventListener() {},
  }));
}

export function renderApp(path = "/") {
  return render(
    <ThemeProvider>
      <ApiStatusProvider>
        <HistoryProvider>
          <MemoryRouter initialEntries={[path]}>
            <App />
          </MemoryRouter>
        </HistoryProvider>
      </ApiStatusProvider>
    </ThemeProvider>,
  );
}
