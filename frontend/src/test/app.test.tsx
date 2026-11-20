import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { THEME_STORAGE_KEY } from "@/contexts/ThemeContext";
import { BASE_ROUTES, HEALTH, NOT_READY, READY, renderApp, stubApi } from "./utils";

const NOT_READY_ROUTES = { "/health": [200, HEALTH] as [number, unknown], "/ready": [503, NOT_READY] as [number, unknown] };

describe("routing", () => {
  it("renders the overview with the product identity", () => {
    stubApi(NOT_READY_ROUTES);
    renderApp("/");
    expect(screen.getByRole("heading", { name: "StratoSense", level: 1 })).toBeInTheDocument();
    expect(screen.getByText("Satellite Cloud Intelligence, Pixel by Pixel.")).toBeInTheDocument();
  });

  it("exposes all seven sections and every one opens a real page", async () => {
    stubApi({ ...BASE_ROUTES, "/samples": [200, []], "/performance": [200, { available: false, reason: "x", metrics: null, history: null, rgb_comparison: null, figures: [] }] });
    renderApp("/");
    const nav = screen.getByRole("navigation", { name: "Primary" });
    const expected: Array<[string, string]> = [
      ["Analyze", "Analyze"],
      ["Sample Library", "Sample library"],
      ["Model Performance", "Model performance"],
      ["Mission & Data", "Mission & data"],
      ["Methodology", "Methodology"],
      ["About", "About StratoSense"],
    ];
    for (const [link, heading] of expected) {
      await userEvent.click(within(nav).getByRole("link", { name: link }));
      expect(await screen.findByRole("heading", { name: heading, level: 1 }, { timeout: 8000 })).toBeInTheDocument();
    }
    await userEvent.click(within(nav).getByRole("link", { name: "Overview" }));
    expect(nav).toHaveTextContent("Overview");
    expect(screen.queryByText("Planned")).not.toBeInTheDocument();
  });

  it("shows a not-found page for unknown routes", () => {
    stubApi(NOT_READY_ROUTES);
    renderApp("/does-not-exist");
    expect(screen.getByRole("heading", { name: "Page not found" })).toBeInTheDocument();
  });
});

describe("theme", () => {
  it("defaults to dark, toggles to light and persists the choice", async () => {
    stubApi(NOT_READY_ROUTES);
    renderApp("/");
    expect(document.documentElement).toHaveAttribute("data-theme", "dark");
    await userEvent.click(screen.getByRole("button", { name: "Switch to light theme" }));
    expect(document.documentElement).toHaveAttribute("data-theme", "light");
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("light");
  });

  it("restores a saved theme on load", () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, "light");
    stubApi(NOT_READY_ROUTES);
    renderApp("/");
    expect(document.documentElement).toHaveAttribute("data-theme", "light");
  });
});

describe("pipeline status (overview)", () => {
  it("reports an unloaded model honestly, with the backend's reason", async () => {
    stubApi(NOT_READY_ROUTES);
    renderApp("/");
    await waitFor(() => expect(screen.getByText(/Online · v0.1.0 · test/)).toBeInTheDocument());
    expect(screen.getByText(/Not loaded\./)).toBeInTheDocument();
    expect(screen.getByText(/No model checkpoint found/)).toBeInTheDocument();
    expect(screen.getByText("Unavailable until a trained model is loaded.")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("API online");
  });

  it("shows the API as offline when it cannot be reached", async () => {
    stubApi("network-error");
    renderApp("/");
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("API offline"));
    expect(screen.getByText("Could not reach the StratoSense API.")).toBeInTheDocument();
  });

  it("shows a loaded model when the backend reports ready", async () => {
    stubApi(BASE_ROUTES);
    renderApp("/");
    await waitFor(() => expect(screen.getByText(/Loaded · v1.0.0 · cpu/)).toBeInTheDocument());
    expect(READY.ready).toBe(true);
  });

  it("re-checks the API when asked", async () => {
    const fetchMock = stubApi(NOT_READY_ROUTES);
    renderApp("/");
    await waitFor(() => expect(screen.getByText(/Online/)).toBeInTheDocument());
    const before = fetchMock.mock.calls.length;
    await userEvent.click(screen.getByRole("button", { name: /Check again/ }));
    await waitFor(() => expect(fetchMock.mock.calls.length).toBeGreaterThan(before));
  });

  it("falls back to a static globe, with an explanation, when WebGL is unavailable", () => {
    stubApi(NOT_READY_ROUTES);
    renderApp("/");
    expect(screen.getByText(/no WebGL support/)).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Illustration of the Earth" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Pause animation|Resume animation/ })).not.toBeInTheDocument();
  });

  it("labels the globe as an illustration in the mission info panel", async () => {
    stubApi(NOT_READY_ROUTES);
    renderApp("/");
    await userEvent.click(screen.getByRole("button", { name: "Mission information" }));
    expect(screen.getByText(/not live satellite telemetry/)).toBeInTheDocument();
  });
});
