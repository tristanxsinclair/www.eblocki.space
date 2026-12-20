import { fireEvent, render, screen, act } from "@testing-library/react";
import { HelmetProvider } from "react-helmet-async";
import { afterEach, describe, expect, it, vi } from "vitest";
import Landing from "@/pages/Landing";

function renderPage() { return render(<HelmetProvider><Landing /></HelmetProvider>); }
afterEach(() => vi.useRealTimers());

describe("CSGP public demo", () => {
  it("keeps signing locked until a real pause and explicit calm-state selection", () => {
    vi.useFakeTimers();
    const clock = vi.spyOn(performance, "now");
    clock.mockReturnValue(0);
    renderPage();
    const sign = screen.getByRole("button", { name: "Sign & Emit Receipt" });
    fireEvent.click(screen.getByRole("button", { name: "CALM_GROUNDED" }));
    expect(sign).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Start 20-second grounding demo" }));
    clock.mockReturnValue(19000);
    act(() => vi.advanceTimersByTime(19000));
    expect(sign).toBeDisabled();
    clock.mockReturnValue(20000);
    act(() => vi.advanceTimersByTime(1000));
    expect(sign).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "RUSHED_REACTIVE" }));
    expect(sign).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Reset" }));
    expect(sign).toBeDisabled();
    clock.mockRestore();
  });
  it("copies the displayed unsigned receipt without claiming verification", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    renderPage();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Copy JSON" })));
    const receipt = JSON.parse(writeText.mock.calls[0][0]);
    expect(receipt.demo_only).toBe(true);
    expect(receipt.cryptographic_proof.signature_verified).toBe(false);
    expect(receipt.final_gate_status).toBe("QUARANTINED_FOR_HUMAN_AGENCY");
  });
});
