import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { HelmetProvider } from "react-helmet-async";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import Landing from "@/pages/Landing";

vi.mock("@/lib/eblocki/analytics", () => ({ logEvent: vi.fn() }));

function openLanding() {
  render(<HelmetProvider><MemoryRouter><Landing /></MemoryRouter></HelmetProvider>);
}

afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("universal landing sample verdict behavior", () => {
  it.each([
    ["Writing & Thinking", "Strong proof // structural gap flagged for tomorrow."],
    ["Building & Code", "Verified proof // error handling needs tightening."],
    ["Skill & Discipline", "Verified proof // consistency streak intact."],
  ])("evaluates the output sample for %s against its own standard", (mode, verdict) => {
    vi.useFakeTimers();
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    openLanding();
    fireEvent.mouseDown(screen.getByRole("tab", { name: mode }), { button: 0, ctrlKey: false });
    expect(screen.getByRole("status")).toHaveTextContent("STATUS: UNVERIFIED");
    fireEvent.click(screen.getByRole("button", { name: "Test a sample verdict" }));
    expect(screen.getByRole("button", { name: "Checking sample…" })).toBeDisabled();
    act(() => { vi.advanceTimersByTime(550); });
    expect(screen.getByRole("status")).toHaveTextContent(verdict);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it.each(["Writing & Thinking", "Building & Code", "Skill & Discipline"])("rejects vague effort rather than awarding progress in %s", (mode) => {
    vi.useFakeTimers();
    openLanding();
    fireEvent.mouseDown(screen.getByRole("tab", { name: mode }), { button: 0, ctrlKey: false });
    fireEvent.click(screen.getByRole("radio", { name: "Vague effort" }));
    fireEvent.click(screen.getByRole("button", { name: "Test a sample verdict" }));
    act(() => { vi.advanceTimersByTime(550); });
    expect(screen.getByRole("status")).toHaveTextContent("VERDICT: REJECTED");
    expect(screen.getByRole("status")).toHaveTextContent("NEXT MOVE LOCKED");
  });

  it("clears a prior verdict when the evidence or track changes", () => {
    vi.useFakeTimers();
    openLanding();
    fireEvent.click(screen.getByRole("button", { name: "Test a sample verdict" }));
    act(() => { vi.advanceTimersByTime(550); });
    fireEvent.click(screen.getByRole("radio", { name: "Vague effort" }));
    expect(screen.getByRole("status")).toHaveTextContent("STATUS: UNVERIFIED");
    fireEvent.click(screen.getByRole("button", { name: "Test a sample verdict" }));
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Building & Code" }), { button: 0, ctrlKey: false });
    act(() => { vi.advanceTimersByTime(1000); });
    expect(screen.getByRole("status")).toHaveTextContent("STATUS: UNVERIFIED");
    expect(screen.getByRole("radio", { name: "Real output" })).toHaveAttribute("aria-checked", "true");
  });

  it("cancels a pending result when switching evidence", () => {
    vi.useFakeTimers();
    openLanding();
    fireEvent.click(screen.getByRole("button", { name: "Test a sample verdict" }));
    fireEvent.click(screen.getByRole("radio", { name: "Vague effort" }));
    act(() => { vi.advanceTimersByTime(1000); });
    expect(screen.getByRole("status")).toHaveTextContent("STATUS: UNVERIFIED");
  });
});
