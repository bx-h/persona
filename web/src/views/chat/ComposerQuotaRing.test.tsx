// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import * as usage from "../../lib/usage-windows";
import { ComposerQuotaRing } from "./ComposerQuotaRing";

function account(provider: string, name: string, short: number, weekly: number): usage.UsageAccount {
  const resets_at = new Date(Date.now() + 600_000).toISOString();
  return {
    id: name, provider, name, local: true, sampled_at: new Date().toISOString(),
    windows: [
      { label: "5h", window_minutes: 300, used_percent: 100 - short, resets_at },
      { label: "7d", window_minutes: 10080, used_percent: 100 - weekly, resets_at },
    ],
  };
}

function ring(engine: string, provider = engine, model?: string) {
  return <ComposerQuotaRing machineId="desktop" selection={{ engine, provider, model }} />;
}

const button = () => screen.getByRole("button");

beforeEach(() => {
  vi.spyOn(usage, "useUsageWindows").mockReturnValue([account("claude", "Claude Pro", 58, 90), account("codex", "Codex Plus", 83, 8)]);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("switches between selected accounts including two launchers on one machine", () => {
  const plus = account("codex", "Plus", 23, 60);
  const pro = account("codex", "Pro", 45, 80);
  plus.machine_launchers = { desktop: ["personal"] };
  pro.machine_launchers = { desktop: ["work"] };
  vi.mocked(usage.useUsageWindows).mockReturnValue([plus, pro]);
  const view = render(ring("codex", "personal"));
  expect(button().textContent).toBe("23%");
  view.rerender(ring("codex", "work"));
  expect(button().textContent).toBe("45%");
});

it("takes the tighter window in either order regardless of protection thresholds", () => {
  const view = render(ring("claude"));
  expect(button().textContent).toBe("58%");
  view.rerender(ring("codex"));
  expect(button().textContent).toBe("8%");
  const plan = account("codex", "Plus", 43, 50);
  plan.windows[1].protect_percent = 90;
  vi.mocked(usage.useUsageWindows).mockReturnValue([plan]);
  view.rerender(ring("codex"));
  expect(button().textContent).toBe("43%");
});

it("uses green at 20, orange below 20 and red only at zero", () => {
  const view = render(ring("codex"));
  for (const [value, tone] of [[20, "green"], [19, "orange"], [1, "orange"], [0, "red"]] as const) {
    vi.mocked(usage.useUsageWindows).mockReturnValue([account("codex", "Plus", value, 100)]);
    view.rerender(ring("codex"));
    expect(button().classList.contains("text-" + tone)).toBe(true);
  }
});

it("opens all accounts on hover and click with resets and current account highlighted", async () => {
  const claude = account("claude", "Claude Pro", 58, 90);
  vi.mocked(usage.useUsageWindows).mockReturnValue([claude, account("codex", "Codex Plus", 83, 8)]);
  render(ring("claude"));
  fireEvent.pointerEnter(button(), { pointerType: "mouse" });
  const panel = within(await screen.findByRole("dialog"));
  expect(panel.getByText("Claude Pro").closest("section")?.getAttribute("aria-current")).toBe("true");
  expect(panel.getByText("Codex Plus")).toBeTruthy();
  expect(panel.getAllByText("7d")).toHaveLength(2);
  expect(panel.getAllByText("5h")).toHaveLength(2);
  expect(panel.getByText("8%")).toBeTruthy();
  expect(panel.getAllByText(usage.resetLabel(claude.windows[0].resets_at))).toHaveLength(4);
  fireEvent.click(button());
  fireEvent.pointerLeave(button(), { pointerType: "mouse" });
  fireEvent.keyDown(window, { key: "Escape" });
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(button());
  expect(within(screen.getByRole("dialog")).getByText("Codex Plus")).toBeTruthy();
});

it("hides for unmatched, ambiguous, empty and stale data", () => {
  const view = render(ring("unknown"));
  expect(screen.queryByRole("button")).toBeNull();
  const plan = account("codex", "Plus", 20, 30);
  for (const accounts of [[], [plan, { ...plan, id: "other" }], [{ ...plan, stale: true }], [{ ...plan, windows: [] }]]) {
    vi.mocked(usage.useUsageWindows).mockReturnValue(accounts);
    view.rerender(ring("codex"));
    expect(screen.queryByRole("button")).toBeNull();
  }
});

it("tracks rapid model switches within a shared Google subscription synchronously", () => {
  const google = account("antigravity", "Google AI Pro", 97, 0);
  google.windows[0].model = "Claude";
  google.windows[1].model = "Gemini";
  vi.mocked(usage.useUsageWindows).mockReturnValue([google]);
  const view = render(ring("agy", "agy", "Gemini"));
  for (const model of ["Claude", "Gemini", "Claude", "Gemini", "Claude"]) {
    view.rerender(ring("agy", "agy", model));
    expect(button().textContent).toBe(model === "Claude" ? "97%" : "0%");
  }
});
