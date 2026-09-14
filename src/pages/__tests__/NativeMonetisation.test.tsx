import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Pricing from "@/pages/Pricing";
import Founder from "@/pages/Founder";
import CheckoutReturn from "@/pages/CheckoutReturn";
import { UpgradeCard } from "@/components/eblocki/UpgradeCard";
import { BillingCard } from "@/components/eblocki/BillingCard";
import { UpgradeGate } from "@/components/eblocki/UpgradeGate";
import { ProductMatchPanel } from "@/components/eblocki/ProductMatchPanel";
import { StripeEmbeddedCheckout } from "@/components/StripeEmbeddedCheckout";
import type { AccessLevel } from "@/lib/eblocki/access-level";

const state = vi.hoisted(() => ({ runtime: "web", level: "free" as AccessLevel, invoke: vi.fn(), getStripe: vi.fn() }));
vi.mock("@capacitor/core", () => ({ Capacitor: { isNativePlatform: () => state.runtime !== "web", getPlatform: () => state.runtime } }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "test-user", email: "test@example.com" } }) }));
vi.mock("@/hooks/useSubscription", () => ({ useSubscription: () => ({ accessLevel: state.level, isActive: state.level !== "free", loading: false, row: null }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke: state.invoke } } }));
vi.mock("@/lib/stripe", async (original) => ({ ...await original<object>(), isPaymentsConfigured: () => true, getStripeEnvironment: () => "sandbox", getStripe: state.getStripe }));
vi.mock("@/components/PaymentTestModeBanner", () => ({ PaymentTestModeBanner: () => null }));
vi.mock("@/hooks/useHaptics", () => ({ haptics: { light: vi.fn() } }));
vi.mock("@stripe/react-stripe-js", () => ({
  EmbeddedCheckoutProvider: ({ options }: { options: { fetchClientSecret: () => Promise<string> } }) => <button onClick={() => void options.fetchClientSecret()}>Stripe session</button>,
  EmbeddedCheckout: () => null,
}));
function show(ui: React.ReactNode, route = "/") {
  return render(<HelmetProvider><MemoryRouter initialEntries={[route]}>{ui}</MemoryRouter></HelmetProvider>);
}
beforeEach(() => { state.runtime = "web"; state.level = "free"; vi.clearAllMocks(); state.invoke.mockResolvedValue({ data: { clientSecret: "secret", url: "https://billing.stripe.com/test" }, error: null }); vi.spyOn(window, "open").mockImplementation(() => null); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it.each(["monthly", "yearly"])("web pricing starts %s Stripe checkout", async (interval) => {
  show(<Pricing />);
  if (interval === "yearly") fireEvent.click(screen.getByText("Yearly — save 55%"));
  fireEvent.click(screen.getByRole("button", { name: "Go Pro" }));
  fireEvent.click(screen.getByText("Stripe session"));
  await waitFor(() => expect(state.invoke).toHaveBeenCalledWith("create-checkout", { body: expect.objectContaining({ priceId: `pro_${interval}`, userId: "test-user", environment: "sandbox" }) }));
});
it.each(["pro", "founder"] as const)("web %s billing opens the portal", async (level) => {
  state.level = level; show(<BillingCard />);
  fireEvent.click(screen.getByRole("button", { name: level === "pro" ? "Manage billing" : "View receipts" }));
  await waitFor(() => expect(window.open).toHaveBeenCalledWith("https://billing.stripe.com/test", "_blank", "noopener,noreferrer"));
});
it("web upgrade card retains its billing action", async () => {
  show(<UpgradeCard currentLevel="pro" />); fireEvent.click(screen.getByText("Manage subscription"));
  await waitFor(() => expect(state.invoke).toHaveBeenCalledWith("create-portal-session", expect.anything()));
});

describe.each(["ios", "android"])("%s purchase freeze", (runtime) => {
  beforeEach(() => { state.runtime = runtime; });
  it.each([["/pricing", Pricing], ["/founder", Founder], ["/checkout/return", CheckoutReturn]] as const)("direct %s navigation is safe", (path, Page) => {
    show(<Routes><Route path={path} element={<Page />} /><Route path="/" element={<p>Eblocki home</p>} /></Routes>, path);
    expect(screen.getByText("Plans are not available for purchase in this mobile release.")).toBeInTheDocument();
    expect(screen.getAllByRole("link")).toHaveLength(1);
    fireEvent.click(screen.getByRole("link", { name: "Back to Eblocki" }));
    expect(screen.getByText("Eblocki home")).toBeInTheDocument();
    expect(state.invoke).not.toHaveBeenCalled(); expect(state.getStripe).not.toHaveBeenCalled();
  });
  it.each(["free", "pro", "founder"] as const)("%s has no upgrade or billing actions and retains access display", (level) => {
    state.level = level;
    show(<><UpgradeCard currentLevel={level} /><BillingCard /></>);
    expect(screen.getByRole("heading")).toHaveTextContent(level === "founder" ? "Founder — lifetime" : level === "pro" ? "Pro" : "Free");
    expect(screen.queryByRole("button")).toBeNull(); expect(screen.queryByRole("link")).toBeNull();
    expect(state.invoke).not.toHaveBeenCalled(); expect(window.open).not.toHaveBeenCalled();
  });
  it("blocks an independently mounted Stripe checkout", () => {
    const { container } = show(<StripeEmbeddedCheckout priceId="pro_monthly" returnUrl="https://example.com" />);
    expect(container).toBeEmptyDOMElement(); expect(state.getStripe).not.toHaveBeenCalled(); expect(state.invoke).not.toHaveBeenCalled();
  });
  it.each(["free", "pro", "founder"] as const)("retains %s feature gating without an upsell", (level) => {
    show(<UpgradeGate feature="court_of_evidence" accessLevel={level}><p>Existing feature</p></UpgradeGate>);
    expect(!!screen.queryByText("Existing feature")).toBe(level !== "free");
    expect(screen.queryByRole("button")).toBeNull();
  });
  it("suppresses commercial recommendations", () => {
    const { container } = show(<ProductMatchPanel accessLevel="free" />);
    expect(container).toBeEmptyDOMElement();
  });
});
