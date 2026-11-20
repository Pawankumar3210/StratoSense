import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { MetricValues, PerformanceResponse, ProtocolMetrics } from "@/types/api";
import { BASE_ROUTES, SAMPLE, renderApp, stubApi } from "./utils";

const m = (v: number): MetricValues => ({ iou: v, dice: v, precision: v, recall: v, pixel_accuracy: v });
const protocol = (v: number): ProtocolMetrics => ({
  scenes: [{ scene_id: "LC08_TEST_SCENE_1", tp: 1, fp: 2, fn: 3, tn: 4, ...m(v) }],
  scene_average: m(v),
  scenes_counted_per_metric: { iou: 1, dice: 1, precision: 1, recall: 1, pixel_accuracy: 1 },
  pooled_counts: { tp: 10, fp: 20, fn: 30, tn: 40 },
  pooled_metrics: m(v),
});
const PERF: PerformanceResponse = {
  available: true,
  reason: null,
  metrics: {
    model_version: "1.0.0",
    input_bands: ["red", "green", "blue", "nir"],
    threshold: 0.45,
    threshold_source: "checkpoint (selected on validation scenes)",
    n_scenes: 1,
    evaluated_utc: "2026-01-01T00:00:00+00:00",
    training_seconds: 600,
    best_val_iou: 0.8,
    protocol_notes: { valid_pixels: "Nodata pixels excluded.", official_all_pixels: "All pixels, as the official script does." },
    official_all_pixels: protocol(0.7),
    valid_pixels: protocol(0.8123),
  },
  history: [{ epoch: 1, train_loss: 0.5, val_loss: 0.4, val_iou: 0.6, lr: 0.001, epoch_seconds: 5 }],
  rgb_comparison: { rgb: m(0.78), rgb_nir: m(0.8), delta_rgbnir_minus_rgb: m(0.02), conclusion: "RGB+NIR scored higher IoU by 0.0200 in this run.", training_seconds: { rgb: 1, rgb_nir: 2 } },
  figures: [{ name: "confusion_matrix.png", url: "/api/v1/performance/figures/confusion_matrix.png" }],
};

describe("sample library", () => {
  it("lists real samples with metadata and deep links into the analysis workspace", async () => {
    stubApi({ ...BASE_ROUTES, "/samples": [200, [SAMPLE]] });
    renderApp("/samples");
    expect(await screen.findByText(SAMPLE.name)).toBeInTheDocument();
    expect(screen.getByText(/Landsat 8 · 384 × 384 px/)).toBeInTheDocument();
    expect(screen.getByText("NIR")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Analyze this sample" })).toHaveAttribute("href", "/analyze?sample=sample-01");
    await userEvent.click(screen.getByRole("button", { name: "Show reference mask" }));
    expect(screen.getByAltText(`Reference cloud mask for ${SAMPLE.name}`)).toBeInTheDocument();
  });

  it("shows an honest empty state and handles API errors with retry", async () => {
    stubApi({ ...BASE_ROUTES, "/samples": [200, []] });
    renderApp("/samples");
    expect(await screen.findByText("No sample images are available on this server")).toBeInTheDocument();
  });

  it("shows the error when the API fails", async () => {
    stubApi({ ...BASE_ROUTES, "/samples": [500, { detail: "boom" }] });
    renderApp("/samples");
    expect(await screen.findByRole("alert")).toHaveTextContent("boom");
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });
});

describe("model performance", () => {
  it("says results are unavailable instead of showing numbers when nothing was evaluated", async () => {
    stubApi({ ...BASE_ROUTES, "/performance": [200, { available: false, reason: "No evaluation results have been published.", metrics: null, history: null, rgb_comparison: null, figures: [] }], "/model/info": [503, { detail: "x" }] });
    renderApp("/performance");
    expect(await screen.findByText("Performance data unavailable")).toBeInTheDocument();
    expect(screen.getByText("No evaluation results have been published.")).toBeInTheDocument();
    expect(screen.queryByTestId("metric-iou")).not.toBeInTheDocument();
    expect(screen.getByText(/32 → 64 → 128 → 256/)).toBeInTheDocument();
  });

  it("shows saved metrics, switches evaluation protocol, and lists figures and the RGB comparison", async () => {
    stubApi({ ...BASE_ROUTES, "/performance": [200, PERF], "/model/info": [503, { detail: "x" }] });
    renderApp("/performance");
    expect(await screen.findByTestId("metric-iou")).toHaveTextContent("81.2%");
    expect(screen.getByText(/threshold 0.45, checkpoint \(selected on validation scenes\)/)).toBeInTheDocument();
    expect(screen.getByText(/trained in 10.0 min/)).toBeInTheDocument();
    expect(screen.getByText("LC08_TEST_SCENE_1")).toBeInTheDocument();
    expect(screen.getByText(/TP 10 · FP 20 · FN 30 · TN 40/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Official (all pixels)" }));
    expect(screen.getByTestId("metric-iou")).toHaveTextContent("70.0%");
    expect(screen.getByText("All pixels, as the official script does.")).toBeInTheDocument();

    expect(screen.getByAltText("Confusion matrix (test scenes, valid pixels)")).toBeInTheDocument();
    const rgb = screen.getByRole("heading", { name: "RGB vs RGB + near-infrared" }).closest("section")!;
    expect(within(rgb).getByText(/RGB\+NIR scored higher IoU by 0.0200/)).toBeInTheDocument();
  });

  it("surfaces API errors", async () => {
    stubApi({ ...BASE_ROUTES, "/performance": [500, { detail: "server error" }], "/model/info": [503, {}] });
    renderApp("/performance");
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("server error"));
  });
});

describe("content pages", () => {
  it("methodology states the limitations and metric definitions", () => {
    stubApi(BASE_ROUTES);
    renderApp("/methodology");
    expect(screen.getByText(/not calibrated probabilities/)).toBeInTheDocument();
    expect(screen.getByText(/TP \/ \(TP \+ FP \+ FN\)/)).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /U-Net schematic/ })).toBeInTheDocument();
  });

  it("mission page distinguishes the dataset satellite from uploads and links authoritative sources", () => {
    stubApi(BASE_ROUTES);
    renderApp("/mission");
    expect(screen.getByText(/never assumes that about your file/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "USGS: Landsat 8" })).toHaveAttribute("href", "https://www.usgs.gov/landsat-missions/landsat-8");
    expect(screen.getByText("0.85 – 0.88 µm")).toBeInTheDocument();
  });
});
