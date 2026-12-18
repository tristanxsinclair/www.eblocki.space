import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Layers, LogOut, Menu, Settings } from "lucide-react";
import { MobileBottomNav } from "./MobileBottomNav";
import { EblockiLogo } from "./EblockiLogo";

export function AppShell({ children }: { children: React.ReactNode }) {
  const { signOut } = useAuth();
  const navigate = useNavigate();
  return (
    <div className="min-h-[100dvh] w-full bg-background text-foreground">
      <header className="sticky top-0 z-30 border-b border-border bg-background/95 backdrop-blur safe-top">
        <div className="mx-auto flex min-h-16 max-w-5xl items-center justify-between gap-3 px-4 sm:px-6">
          <Link to="/dashboard" aria-label="Eblocki Today"><EblockiLogo variant="compact" size="sm" /></Link>
          <nav aria-label="Workspace navigation" className="hidden items-center gap-1 md:flex">
            {[['today', 'Today'], ['proof', 'Proof'], ['coach', 'Coach'], ['history', 'History']].map(([section, label]) => (
              <Button key={section} variant="ghost" size="sm" asChild><Link to={`/dashboard?section=${section}`}>{label}</Link></Button>
            ))}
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
