import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "./pages/NotFound.tsx";
import Landing from "./pages/Landing.tsx";
import Auth from "./pages/Auth.tsx";
import ResetPassword from "./pages/ResetPassword.tsx";
import Workspace from "./pages/Workspace.tsx";
import { workspaceHref, type WorkspaceSection } from "@/lib/eblocki/workspace-navigation";
import Modes from "./pages/Modes.tsx";
import ModeDetail from "./pages/ModeDetail.tsx";
import Settings from "./pages/Settings.tsx";
import { AuthProvider, useAuth } from "@/hooks/useAuth";
import { useTimezoneSync } from "@/hooks/useTimezoneSync";
import Onboarding from "./pages/Onboarding.tsx";
import Install from "./pages/Install.tsx";
import EngineDebug from "./pages/EngineDebug.tsx";
import BetaAdmin from "./pages/BetaAdmin.tsx";
import Welcome from "./pages/Welcome.tsx";
import Why from "./pages/Why.tsx";
import Privacy from "./pages/legal/Privacy.tsx";
import Terms from "./pages/legal/Terms.tsx";
import DataHandling from "./pages/legal/DataHandling.tsx";
import AIDisclosure from "./pages/legal/AIDisclosure.tsx";
import { PageTransition } from "@/components/eblocki/PageTransition";
import { AppSkeleton } from "@/components/eblocki/AppSkeleton";
import { NetworkBanner } from "@/components/eblocki/NetworkBanner";
import OAuthConsent from "./pages/OAuthConsent.tsx";
import Demo from "./pages/Demo.tsx";

const queryClient = new QueryClient();

function Protected({ children }: { children: JSX.Element }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  useTimezoneSync();
  if (loading) return <AppSkeleton />;
  if (!user) {
    return (
      <Navigate
        to="/auth"
        replace
        state={{ from: `${location.pathname}${location.search}${location.hash}` }}
      />
    );
  }
  return children;
}

function WorkspaceRedirect({ section = "today" }: { section?: WorkspaceSection }) {
  const location = useLocation();
  const thread = location.pathname.startsWith("/coach/") && location.pathname !== "/coach/classic" ? location.pathname.split("/")[2] : undefined;
  return <Navigate to={workspaceHref(section, location.search, thread)} state={location.state} replace />;
}

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <AuthProvider>
          <NetworkBanner />
          <PageTransition>
          <Routes>
            <Route path="/onboarding" element={<Protected><Onboarding /></Protected>} />
            <Route path="/" element={<Landing />} />
            <Route path="/demo" element={<Demo />} />
            <Route path="/auth" element={<Auth />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route path="/install" element={<Install />} />
            <Route path="/legal/privacy" element={<Privacy />} />
            <Route path="/legal/terms" element={<Terms />} />
            <Route path="/legal/data-handling" element={<DataHandling />} />
            <Route path="/legal/ai-disclosure" element={<AIDisclosure />} />
            <Route path="/why" element={<Why />} />
            <Route path="/.lovable/oauth/consent" element={<OAuthConsent />} />
            <Route path="/index" element={<Navigate to="/dashboard" replace />} />
            <Route path="/welcome" element={<Protected><Welcome /></Protected>} />
            <Route path="/dashboard" element={<Protected><Workspace /></Protected>} />
            {['/game', '/today', '/operator', '/character', '/gameforge', '/arena', '/systems', '/sheet', '/start', '/start-today', '/proof-week', '/pricing', '/founder', '/checkout/return'].map(path => <Route key={path} path={path} element={<Protected><WorkspaceRedirect /></Protected>} />)}
            {['/coach', '/coach/classic', '/coach/:threadId', '/gm'].map(path => <Route key={path} path={path} element={<Protected><WorkspaceRedirect section="coach" /></Protected>} />)}
            {['/proof', '/log'].map(path => <Route key={path} path={path} element={<Protected><WorkspaceRedirect section="proof" /></Protected>} />)}
            <Route path="/modes" element={<Protected><Modes /></Protected>} />
            <Route path="/modes/:modeId" element={<Protected><ModeDetail /></Protected>} />
            <Route path="/settings" element={<Protected><Settings /></Protected>} />
            <Route path="/dev/engine" element={<Protected><EngineDebug /></Protected>} />
            <Route path="/dev/beta" element={<Protected><BetaAdmin /></Protected>} />
            <Route path="*" element={<NotFound />} />
          </Routes>
          </PageTransition>
        </AuthProvider>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
