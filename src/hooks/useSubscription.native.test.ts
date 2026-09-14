import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useSubscription } from "./useSubscription";
import { canPurchaseInCurrentRuntime } from "@/lib/mobile/purchases";

const state = vi.hoisted(() => ({ runtime: "ios", rows: [] as Array<Record<string, unknown>>, eq: vi.fn() }));
vi.mock("@capacitor/core", () => ({ Capacitor: { isNativePlatform: () => state.runtime !== "web", getPlatform: () => state.runtime } }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "account" } }) }));
vi.mock("@/lib/stripe", async (original) => ({ ...await original<object>(), isPaymentsConfigured: () => true, getStripeEnvironment: () => "live" }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {
  from: () => {
    const query = { select: () => query, eq: (...args: unknown[]) => { state.eq(...args); return query; }, order: () => query, limit: async () => ({ data: state.rows }) };
    return query;
  },
  channel: () => { const channel = { on: () => channel, subscribe: () => channel }; return channel; },
  removeChannel: vi.fn(),
} }));
afterEach(cleanup);
describe.each(["web", "ios", "android"])("%s existing subscription interpretation", (runtime) => {
  it.each([
    ["pro_monthly", "active", null, "pro"],
    ["pro_yearly", "trialing", null, "pro"],
    ["founder_lifetime", "active", null, "founder"],
    ["pro_monthly", "canceled", "2099-01-01", "pro"],
    ["pro_monthly", "canceled", "2000-01-01", "free"],
  ])("preserves %s / %s / %s as %s", async (price, status, end, level) => {
    state.runtime = runtime; state.eq.mockClear();
    state.rows = [{ price_id: price, status, current_period_end: end }];
    const { result } = renderHook(() => useSubscription());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.accessLevel).toBe(level);
    expect(state.eq).toHaveBeenCalledWith("environment", "live");
    expect(canPurchaseInCurrentRuntime()).toBe(runtime === "web");
  });
  it("preserves Founder priority over a newer Pro row", async () => {
    state.runtime = runtime;
    state.rows = [{ price_id: "pro_monthly", status: "active" }, { price_id: "founder_lifetime", status: "active" }];
    const { result } = renderHook(() => useSubscription());
    await waitFor(() => expect(result.current.accessLevel).toBe("founder"));
  });
});
