import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { UPLOAD, BASE_ROUTES, HEALTH, NOT_READY, SAMPLE, analysis, renderApp, stubApi, stubImageLoading, stubReducedMotion } from "./utils";

beforeEach(() => {
  stubImageLoading();
  stubReducedMotion(true); // deterministic viewer: no reveal animation
});

const sampleRoutes = (extra = {}) => ({
  ...BASE_ROUTES,
  "/samples": [200, [SAMPLE]] as [number, unknown],
  "POST /predict/sample": [200, analysis()] as [number, unknown],
  ...extra,
});

async function openSamples() {
  await userEvent.click(await screen.findByRole("tab", { name: "Sample library" }));
}

describe("model availability", () => {
  it("explains why analysis is blocked and disables inputs when the model is unavailable", async () => {
    stubApi({ "/health": [200, HEALTH], "/ready": [503, NOT_READY] });
    renderApp("/analyze");
    expect(await screen.findByRole("alert")).toHaveTextContent(/model isn’t available.*No model checkpoint/);
    expect(screen.getByRole("button", { name: "Choose file" })).toBeDisabled();
  });
});

describe("sample analysis", () => {
  it("runs a sample, shows real coverage, the viewer and exports", async () => {
    const fetchMock = stubApi(sampleRoutes());
    renderApp("/analyze");
    await openSamples();
    await waitFor(() => expect(screen.getByRole("button", { name: "Analyze sample" })).toBeEnabled());
    await userEvent.click(screen.getByRole("button", { name: "Analyze sample" }));

    expect(await screen.findByTestId("cloud-percent")).toHaveTextContent("25.0%");
    expect(screen.getByTestId("clear-percent")).toHaveTextContent("75.0%");
    expect(screen.getByText("38-Cloud sample")).toBeInTheDocument();
    expect(screen.getByText("Sensor: Landsat 8")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /Coverage distribution: 25.0 percent cloud/ })).toBeInTheDocument();
    expect(screen.getByRole("slider", { name: /Comparison position/ })).toBeInTheDocument();
    expect(screen.getByAltText("Original RGB composite")).toBeInTheDocument();
    expect(await screen.findByAltText("Predicted cloud mask")).toBeInTheDocument();
    expect(screen.getByText(/model predictions, not ground truth/)).toBeInTheDocument();

    const aid = "a".repeat(32);
    expect(screen.getByRole("link", { name: "Download Segmentation mask (PNG)" })).toHaveAttribute(
      "href",
      expect.stringContaining(`/api/v1/exports/${aid}/mask?threshold=0.5`),
    );
    for (const name of ["Coverage report (JSON)", "Coverage report (CSV)", "Probability map (PNG)", "Visual comparison (PNG)"]) {
      expect(screen.getByRole("link", { name: `Download ${name}` })).toBeInTheDocument();
    }
    const call = fetchMock.mock.calls.find(([u]) => String(u).endsWith("/predict/sample"))!;
    expect(JSON.parse(call[1]!.body as string)).toMatchObject({ sample_id: "sample-01" });
  });

  it("recomputes coverage and exports when the threshold changes, without re-running the model", async () => {
    const fetchMock = stubApi(
      sampleRoutes({
        ["GET /analyses/" + "a".repeat(32)]: (_b: unknown, url: string) => {
          const t = Number(new URL(url).searchParams.get("threshold") ?? 0.5);
          const cloud = t > 0.6 ? 10 : 25;
          return [200, analysis({ threshold: t, coverage: { valid_pixels: 100000, cloud_pixels: cloud * 1000, cloud_percent: cloud, clear_percent: 100 - cloud } })];
        },
      }),
    );
    renderApp("/analyze");
    await openSamples();
    await waitFor(() => expect(screen.getByRole("button", { name: "Analyze sample" })).toBeEnabled());
    await userEvent.click(screen.getByRole("button", { name: "Analyze sample" }));
    await screen.findByTestId("cloud-percent");

    const slider = screen.getByLabelText(/Prediction threshold/);
    fireEvent.change(slider, { target: { value: "0.7" } });
    await waitFor(() => expect(screen.getByTestId("cloud-percent")).toHaveTextContent("10.0%"), { timeout: 3000 });
    expect(screen.getByRole("link", { name: "Download Segmentation mask (PNG)" })).toHaveAttribute("href", expect.stringContaining("threshold=0.7"));
    expect(fetchMock.mock.calls.filter(([u]) => String(u).includes("/predict")).length).toBe(1);

    await userEvent.click(screen.getByRole("button", { name: "Reset" }));
    await waitFor(() => expect(screen.getByTestId("cloud-percent")).toHaveTextContent("25.0%"), { timeout: 3000 });
  });

  it("starts a sample run from a deep link and records it in the session history", async () => {
    stubApi(sampleRoutes());
    renderApp("/analyze?sample=sample-01");
    expect(await screen.findByTestId("cloud-percent")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "New analysis" }));
    const history = await screen.findByRole("link", { name: "Reopen" });
    expect(history).toHaveAttribute("href", `/analyze?analysis=${"a".repeat(32)}`);
    expect(screen.getByText(/25.0%/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Clear history" }));
    expect(screen.getByText("No analyses in this session yet")).toBeInTheDocument();
  });

  it("marks an expired analysis when reopening fails", async () => {
    stubApi({ ...BASE_ROUTES, "/samples": [200, []] });
    window.sessionStorage.setItem(
      "stratosense-history",
      JSON.stringify([{ analysis_id: "c".repeat(32), filename: "old.tif", created_at: "2026-01-01T10:00:00+00:00", cloud_percent: 40, model_version: "1.0.0", status: "completed" }]),
    );
    renderApp("/analyze?analysis=" + "c".repeat(32));
    expect(await screen.findByRole("alert")).toHaveTextContent("Not found");
    await userEvent.click(screen.getByRole("button", { name: "Start over" }));
    expect(await screen.findByText("Expired")).toBeInTheDocument();
  });

  it("shows an empty state when no samples are bundled", async () => {
    stubApi({ ...BASE_ROUTES, "/samples": [200, []] });
    renderApp("/analyze");
    await openSamples();
    expect(await screen.findByText("No sample images are available on this server")).toBeInTheDocument();
  });
});

describe("custom upload", () => {
  const file = () => new File([new Uint8Array([73, 73, 42, 0])], "scene.tif", { type: "image/tiff" });

  it("requires band confirmation when the file does not identify its bands, then analyzes", async () => {
    const fetchMock = stubApi({
      ...BASE_ROUTES,
      "/samples": [200, []],
      "POST /uploads": [200, UPLOAD],
      ["/uploads/" + UPLOAD.upload_id + "/preview"]: [200, {}],
      "POST /predict": [200, analysis({ source: "upload", filename: "scene.tif", sensor: null, has_ground_truth: false, sample_id: null, image_urls: analysis().image_urls })],
    });
    renderApp("/analyze");
    await userEvent.upload(await screen.findByLabelText("GeoTIFF file"), file());

    expect(await screen.findByText("Bands not identified in file")).toBeInTheDocument();
    expect(screen.getByText("Unknown (not stated in the file)")).toBeInTheDocument();
    const run = screen.getByRole("button", { name: "Run cloud detection" });
    expect(run).toBeDisabled();
    await userEvent.click(screen.getByRole("checkbox", { name: /I confirm these bands are Red, Green, Blue and Near-infrared/ }));
    expect(run).toBeEnabled();
    await userEvent.click(run);

    expect(await screen.findByTestId("cloud-percent")).toBeInTheDocument();
    expect(screen.getByText("Your upload")).toBeInTheDocument();
    expect(screen.getByText("Sensor: unknown")).toBeInTheDocument();
    const call = fetchMock.mock.calls.find(([u]) => String(u).endsWith("/predict"))!;
    expect(JSON.parse(call[1]!.body as string)).toEqual({ upload_id: UPLOAD.upload_id, band_map: [1, 2, 3, 4], confirm_band_order: true });
  });

  it("lets files with identified bands run without extra confirmation and validates the band choice", async () => {
    stubApi({
      ...BASE_ROUTES,
      "/samples": [200, []],
      "POST /uploads": [200, { ...UPLOAD, band_map_source: "metadata", suggested_band_map: [4, 3, 2, 5], band_count: 5, dtypes: Array(5).fill("uint16"), band_descriptions: ["B1", "B2", "B3", "B4", "B5"] }],
    });
    renderApp("/analyze");
    await userEvent.upload(await screen.findByLabelText("GeoTIFF file"), file());
    expect(await screen.findByText("Bands identified from file metadata")).toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    const run = screen.getByRole("button", { name: "Run cloud detection" });
    expect(run).toBeEnabled();
    const [red, green] = screen.getAllByRole("combobox");
    await userEvent.selectOptions(green, (red as HTMLSelectElement).value);
    expect(screen.getByRole("alert")).toHaveTextContent("Choose four different bands");
    expect(run).toBeDisabled();
  });

  it("flags bands that are not 16-bit and blocks running", async () => {
    stubApi({ ...BASE_ROUTES, "/samples": [200, []], "POST /uploads": [200, { ...UPLOAD, dtypes: ["uint16", "uint16", "uint16", "float32"], band_map_source: "metadata", suggested_band_map: [1, 2, 3, 4] }] });
    renderApp("/analyze");
    await userEvent.upload(await screen.findByLabelText("GeoTIFF file"), file());
    expect(await screen.findByRole("alert")).toHaveTextContent(/Band 4 is not 16-bit/);
    expect(screen.getByRole("button", { name: "Run cloud detection" })).toBeDisabled();
  });

  it("rejects non-GeoTIFF files before upload", async () => {
    const fetchMock = stubApi({ ...BASE_ROUTES, "/samples": [200, []] });
    renderApp("/analyze");
    const input = await screen.findByLabelText("GeoTIFF file");
    fireEvent.change(input, { target: { files: [new File(["x"], "photo.jpg", { type: "image/jpeg" })] } });
    expect(await screen.findByRole("alert")).toHaveTextContent(/GeoTIFF file \(.tif or .tiff\)/);
    expect(fetchMock.mock.calls.some(([u]) => String(u).includes("/uploads"))).toBe(false);
  });

  it("surfaces the server's validation message and lets the user start over", async () => {
    stubApi({ ...BASE_ROUTES, "/samples": [200, []], "POST /uploads": [422, { detail: "The model needs four bands (red, green, blue, near-infrared); this file has 3." }] });
    renderApp("/analyze");
    await userEvent.upload(await screen.findByLabelText("GeoTIFF file"), file());
    expect(await screen.findByRole("alert")).toHaveTextContent("this file has 3");
    await userEvent.click(screen.getByRole("button", { name: "Start over" }));
    expect(screen.getByRole("button", { name: "Choose file" })).toBeInTheDocument();
  });
});

describe("result viewer controls", () => {
  async function openViewer() {
    stubApi(sampleRoutes());
    renderApp("/analyze?sample=sample-01");
    await screen.findByTestId("cloud-percent");
    await screen.findByAltText("Predicted cloud mask");
  }

  it("moves the comparison line from the keyboard", async () => {
    await openViewer();
    const handle = screen.getByRole("slider", { name: /Comparison position/ });
    expect(handle).toHaveAttribute("aria-valuenow", "50");
    handle.focus();
    await userEvent.keyboard("{ArrowRight}{ArrowRight}");
    expect(handle).toHaveAttribute("aria-valuenow", "54");
    await userEvent.keyboard("{ArrowLeft}");
    expect(handle).toHaveAttribute("aria-valuenow", "52");
  });

  it("toggles the mask, probability map and reference mask layers", async () => {
    await openViewer();
    const mask = screen.getByRole("button", { name: "Cloud mask" });
    await userEvent.click(mask);
    expect(mask).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByAltText("Predicted cloud mask")).not.toBeInTheDocument();
    await userEvent.click(mask);
    expect(await screen.findByAltText("Predicted cloud mask")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Probability map" }));
    expect(screen.getByAltText("Cloud probability map")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Probability map" }));
    await userEvent.click(screen.getByRole("button", { name: "Reference mask" }));
    expect(screen.getByAltText("Reference cloud mask")).toBeInTheDocument();
  });

  it("zooms and resets", async () => {
    await openViewer();
    expect(screen.getByRole("button", { name: "Zoom out" })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    expect(screen.getByText("150%")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Reset view" }));
    expect(screen.getByText("100%")).toBeInTheDocument();
  });

  it("adjusts overlay opacity on the prediction layer", async () => {
    await openViewer();
    const layer = screen.getByTestId("prediction-layer");
    fireEvent.change(screen.getByLabelText(/Overlay opacity/), { target: { value: "0.4" } });
    expect(within(layer).getByAltText("Predicted cloud mask")).toHaveStyle({ opacity: "0.4" });
  });
});
