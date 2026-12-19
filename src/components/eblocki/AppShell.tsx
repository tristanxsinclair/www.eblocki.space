import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Layers, LogOut, Menu, Settings } from "lucide-react";
import { MobileBottomNav } from "./MobileBottomNav";
import { EblockiLogo } from "./EblockiLogo";
import { workspaceHref, workspaceSection, type WorkspaceSection } from "@/lib/eblocki/workspace-navigation";

const WORKSPACE_LINKS: Array<{ section: WorkspaceSection; label: string }> = [
  { section: "today", label: "Today" },
  { section: "proof", label: "Proof" },
  { section: "coach", label: "Coach" },
  { section: "history", label: "History" },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const { signOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const activeSection = location.pathname === "/dashboard" ? workspaceSection(new URLSearchParams(location.search)) : null;

  return (
    <div className="min-h-[100dvh] w-full bg-background text-foreground">
      <header className="sticky top-0 z-30 border-b border-border bg-background/95 backdrop-blur safe-top">
        <div className="mx-auto flex min-h-16 max-w-5xl items-center justify-between gap-3 px-4 sm:px-6">
          <Link to="/dashboard" aria-label="Eblocki Today"><EblockiLogo variant="compact" size="sm" /></Link>
          <nav aria-label="Workspace navigation" className="hidden items-center gap-1 md:flex">
            {WORKSPACE_LINKS.map(({ section, label }) => {
              const active = activeSection === section;
              return (
                <Button key={section} variant={active ? "secondary" : "ghost"} size="sm" asChild>
                  <Link to={workspaceHref(section)} aria-current={active ? "page" : undefined} className={active ? "text-primary" : undefined}>{label}</Link>
                </Button>
              );
            })}
          </nav>
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" aria-label="Open account menu"><Menu className="h-5 w-5" /></Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem asChild><Link to="/modes"><Layers className="mr-2 h-4 w-4" />Modes</Link></DropdownMenuItem>
              <DropdownMenuItem asChild><Link to="/settings"><Settings className="mr-2 h-4 w-4" />Settings</Link></DropdownMenuItem>
              <DropdownMenuItem onSelect={async () => { await signOut(); navigate('/'); }}><LogOut className="mr-2 h-4 w-4" />Sign out</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>
      <main id="main" className="min-w-0 pb-nav-safe md:pb-0">{children}</main>
      <MobileBottomNav />
    </div>
  );
}
