import React, { useState, useMemo, useRef } from "react";
import { useTheme } from "@/App";
import { useWorkspaceStore } from "@/store/workspace";
import { useListModels } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Moon, Sun, Play, Menu, Code2, Github, CheckCircle2, Search, ChevronDown, LogIn, LogOut, Crown, Zap, Server, BarChart2, X } from "lucide-react";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { AiDropdown } from "@/components/AiDropdown";
import { Badge } from "@/components/ui/badge";
import { useUser, useClerk, Show } from "@clerk/react";
import { useLocation } from "wouter";
import { cn } from "@/lib/utils";

function ModelPicker({
  models,
  value,
  onChange,
  triggerClassName = "",
  listMaxH = "max-h-[280px]",
}: {
  models: { id: string; name: string; provider: string }[];
  value: string;
  onChange: (id: string) => void;
  triggerClassName?: string;
  listMaxH?: string;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(() => {
    if (!search.trim()) return models;
    const q = search.toLowerCase();
    return models.filter(m => m.name.toLowerCase().includes(q) || m.provider.toLowerCase().includes(q));
  }, [models, search]);

  const currentName = models.find(m => m.id === value)?.name ?? "Select model";

  return (
    <div className="relative">
      <button
        className={`flex items-center justify-between gap-2 px-2.5 rounded-md border border-input bg-background text-xs hover:bg-accent transition-colors ${triggerClassName}`}
        onClick={() => { setOpen(v => !v); setTimeout(() => searchRef.current?.focus(), 50); }}
      >
        <span className="truncate text-left">{currentName}</span>
        <ChevronDown className={`w-3 h-3 text-muted-foreground shrink-0 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => { setOpen(false); setSearch(""); }} />
          <div className="absolute top-full left-0 mt-1 z-50 bg-popover border border-border rounded-lg shadow-xl overflow-hidden min-w-[220px] w-full max-w-[calc(100vw-16px)]">
            <div className="p-1.5 border-b border-border">
              <div className="flex items-center gap-1.5 px-2 bg-muted/50 rounded-md">
                <Search className="w-3 h-3 text-muted-foreground shrink-0" />
                <input
                  ref={searchRef}
                  className="flex-1 bg-transparent text-xs py-1.5 outline-none placeholder:text-muted-foreground min-w-0"
                  placeholder="Search models…"
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  onClick={e => e.stopPropagation()}
                  style={{ fontSize: "16px" }}
                />
              </div>
            </div>
            <div className={`overflow-y-auto overscroll-contain ${listMaxH}`} style={{ WebkitOverflowScrolling: 'touch' } as React.CSSProperties}>
              {filtered.length === 0 ? (
                <div className="text-xs text-muted-foreground text-center py-3">No models found</div>
              ) : (
                filtered.map(m => (
                  <button
                    key={m.id}
                    className={`w-full flex items-center gap-2 px-3 py-2 text-left text-xs hover:bg-accent transition-colors ${m.id === value ? "bg-primary/10 text-primary" : ""}`}
                    onClick={() => { onChange(m.id); setOpen(false); setSearch(""); }}
                  >
                    <span className="text-muted-foreground w-14 shrink-0 truncate text-[10px]">{m.provider}</span>
                    <span className="truncate">{m.name}</span>
                  </button>
                ))
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function UserButton() {
  const { user, isLoaded } = useUser();
  const { signOut } = useClerk();
  const [, setLocation] = useLocation();
  const [open, setOpen] = useState(false);
  const { userPlan, userVpsCount } = useWorkspaceStore();

  if (!isLoaded) return null;

  const isPro = userPlan === "pro";
  const vpsLimit = isPro ? Infinity : 2;
  const vpsUsedPct = isPro ? 0 : Math.min((userVpsCount / 2) * 100, 100);

  return (
    <div className="relative">
      <Show when="signed-in">
        {/* Avatar trigger */}
        <button
          onClick={() => setOpen(v => !v)}
          className="flex items-center justify-center w-8 h-8 rounded-full bg-purple-600 hover:bg-purple-500 transition-colors overflow-hidden text-xs font-bold text-white shrink-0 ring-2 ring-transparent hover:ring-purple-400/50"
          title="My account"
        >
          {user?.imageUrl
            ? <img src={user.imageUrl} alt="" className="w-full h-full object-cover" />
            : <span>{(user?.firstName?.[0] ?? user?.primaryEmailAddress?.emailAddress?.[0] ?? "U").toUpperCase()}</span>}
        </button>

        {/* Full-screen overlay + profile sheet */}
        {open && (
          <>
            <div className="fixed inset-0 z-40 bg-black/40 backdrop-blur-sm" onClick={() => setOpen(false)} />
            <div className="fixed right-3 top-14 z-50 w-72 bg-[#161b22] border border-white/10 rounded-2xl shadow-2xl overflow-hidden">
              {/* Close */}
              <button
                onClick={() => setOpen(false)}
                className="absolute right-3 top-3 p-1 rounded-lg text-white/30 hover:text-white hover:bg-white/10 transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>

              {/* Identity */}
              <div className="px-4 pt-4 pb-3 border-b border-white/8">
                <div className="flex items-center gap-3 mb-3">
                  <div className="w-11 h-11 rounded-full bg-purple-600 flex items-center justify-center text-base font-bold text-white shrink-0 overflow-hidden">
                    {user?.imageUrl
                      ? <img src={user.imageUrl} alt="" className="w-full h-full object-cover" />
                      : (user?.firstName?.[0] ?? user?.primaryEmailAddress?.emailAddress?.[0] ?? "U").toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold truncate text-white">{user?.fullName ?? user?.primaryEmailAddress?.emailAddress ?? "User"}</div>
                    <div className="text-[11px] text-white/40 truncate">{user?.primaryEmailAddress?.emailAddress}</div>
                  </div>
                </div>

                {/* Plan badge */}
                <div className={cn(
                  "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border",
                  isPro
                    ? "bg-purple-500/15 border-purple-500/30 text-purple-300"
                    : "bg-white/5 border-white/10 text-white/50"
                )}>
                  <Crown className={cn("w-3 h-3", isPro ? "text-yellow-400" : "text-white/30")} />
                  {isPro ? "Pro Plan" : "Free Plan"}
                </div>
              </div>

              {/* Usage stats */}
              <div className="px-4 py-3 border-b border-white/8 space-y-3">
                <div className="flex items-center gap-2 mb-1">
                  <BarChart2 className="w-3.5 h-3.5 text-white/30" />
                  <span className="text-[11px] text-white/40 font-medium uppercase tracking-wide">Usage</span>
                </div>

                {/* VPS connections */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <div className="flex items-center gap-1.5 text-[11px] text-white/60">
                      <Server className="w-3 h-3" />
                      VPS Connections
                    </div>
                    <span className="text-[11px] text-white/60 font-mono">
                      {userVpsCount} / {isPro ? "∞" : "2"}
                    </span>
                  </div>
                  {!isPro && (
                    <div className="w-full h-1 bg-white/8 rounded-full overflow-hidden">
                      <div
                        className={cn("h-full rounded-full transition-all", vpsUsedPct >= 100 ? "bg-red-500" : "bg-purple-500")}
                        style={{ width: `${vpsUsedPct}%` }}
                      />
                    </div>
                  )}
                  {isPro && (
                    <div className="w-full h-1 bg-purple-500/20 rounded-full" />
                  )}
                </div>

                {/* AI models */}
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-[11px] text-white/60">
                    <Zap className="w-3 h-3" />
                    AI Models
                  </div>
                  <span className="text-[11px] text-emerald-400 font-mono">43 available</span>
                </div>
              </div>

              {/* Actions */}
              <div className="p-2 space-y-0.5">
                {!isPro && (
                  <button
                    onClick={() => { setOpen(false); setLocation("/billing"); }}
                    className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-purple-500/10 border border-purple-500/20 text-purple-300 text-xs font-medium hover:bg-purple-500/20 transition-colors"
                  >
                    <Crown className="w-3.5 h-3.5 text-yellow-400" />
                    Upgrade to Pro — $9/mo
                  </button>
                )}
                {isPro && (
                  <button
                    onClick={() => { setOpen(false); setLocation("/billing"); }}
                    className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-white/60 text-xs hover:bg-white/5 transition-colors"
                  >
                    <Crown className="w-3.5 h-3.5 text-yellow-400" />
                    Manage subscription
                  </button>
                )}
                <button
                  onClick={() => { setOpen(false); signOut().then(() => setLocation("/")); }}
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-white/50 text-xs hover:bg-white/5 hover:text-white/80 transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sign out
                </button>
              </div>
            </div>
          </>
        )}
      </Show>

      <Show when="signed-out">
        <button
          onClick={() => setLocation("/sign-in")}
          className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-white/70 hover:text-white bg-white/5 hover:bg-white/10 border border-white/10 rounded-lg transition-colors shrink-0"
        >
          <LogIn className="w-3.5 h-3.5" />
          Sign in
        </button>
      </Show>
    </div>
  );
}

export function TopBar() {
  const { theme, setTheme } = useTheme();
  const {
    selectedModel,
    setSelectedModel,
    setActiveTab,
    aiFileContext,
    aiFileContextPath,
    githubConnected,
    setSidebarTab,
  } = useWorkspaceStore();
  const { data: models } = useListModels();

  const effectiveModel = selectedModel || models?.[0]?.id || "";
  const currentFileName = aiFileContextPath?.split("/").pop();

  return (
<header className="h-12 border-b border-border bg-card flex items-center justify-between px-3 shrink-0 gap-2 relative">
      {/* Logo */}
      <div className="flex items-center gap-1.5 text-primary font-bold text-base tracking-tight shrink-0">
        <Code2 className="w-4 h-4" />
        <span>CodeHub</span>
      </div>

      {/* Center — model picker */}
       <div className="flex-1 flex items-center justify-center min-w-0 px-1">
        {models && models.length > 0 && (
          <ModelPicker
            models={models}
            value={effectiveModel}
            onChange={setSelectedModel}
          triggerClassName="h-8 w-full max-w-[160px]"
          />
        )}
      </div>

      {/* Right actions */}
      <div className="flex items-center gap-1 shrink-0">
        {/* Deploy shortcut */}
        <Button
          variant="outline"
          size="sm"
          className="h-8 gap-1.5 text-xs bg-primary/10 text-primary border-primary/20 hover:bg-primary/20 hover:text-primary transition-colors px-2.5"
          onClick={() => setActiveTab("deploy")}
        >
          <Play className="w-3.5 h-3.5" />
          <span>Deploy</span>
        </Button>

        {/* Theme toggle */}
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 text-muted-foreground hover:text-foreground"
          onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
        >
          {theme === "dark" ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </Button>

        {/* User account */}
        <UserButton />

        {/* Menu — GitHub + AI assistant */}
        <Sheet>
          <SheetTrigger asChild>
            <Button variant="ghost" size="icon" className="h-8 w-8">
              <Menu className="w-4 h-4" />
            </Button>
          </SheetTrigger>
          <SheetContent side="right" className="w-full p-5">
            <div className="flex flex-col gap-5 py-2">
              <div className="font-semibold text-base">GitHub</div>
              <Button
                size="lg"
                variant="outline"
                className="gap-2 justify-start text-base h-12"
                onClick={() => setSidebarTab("github")}
              >
                <Github className="w-5 h-5" />
                {githubConnected ? "View Repositories" : "Connect GitHub"}
                {githubConnected && <Badge variant="secondary" className="ml-auto text-sm">Connected</Badge>}
              </Button>

              {/* GitHub status indicator */}
              {githubConnected && (
                <div className="flex items-center gap-2 text-sm text-green-500">
                  <CheckCircle2 className="w-4 h-4" />
                  GitHub connected
                </div>
              )}

              {aiFileContext && (
                <>
                  <div className="font-semibold text-base">AI Assistant</div>
                  <AiDropdown
                    codeContext={aiFileContext}
                    contextLabel={currentFileName}
                    placeholder="Ask AI..."
                    variant="button"
                    className="w-full justify-start text-base h-12"
                  />
                </>
              )}
            </div>
          </SheetContent>
        </Sheet>
      </div>
    </header>
  );
}
