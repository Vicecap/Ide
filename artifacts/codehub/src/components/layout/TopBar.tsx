import React, { useState, useMemo, useRef } from "react";
import { useTheme } from "@/App";
import { useWorkspaceStore } from "@/store/workspace";
import { useListModels } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Moon, Sun, Play, Menu, Code2, Github, CheckCircle2, Search, ChevronDown, Globe } from "lucide-react";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { AiDropdown } from "@/components/AiDropdown";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Badge } from "@/components/ui/badge";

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
          <div className="absolute top-full left-0 mt-1 z-50 bg-popover border border-border rounded-lg shadow-xl overflow-hidden min-w-[220px] w-max max-w-[calc(100vw-16px)]">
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

export function TopBar() {
  const { theme, setTheme } = useTheme();
  const {
    selectedModel,
    setSelectedModel,
    setBottomPanelOpen,
    setBottomPanelTab,
    aiFileContext,
    aiFileContextPath,
    githubConnected,
    setSidebarTab,
  } = useWorkspaceStore();
  const { data: models } = useListModels();

  const effectiveModel = selectedModel || models?.[0]?.id || "";
  const currentFileName = aiFileContextPath?.split("/").pop();

  return (
    <header className="h-12 border-b border-border bg-card flex items-center justify-between px-3 shrink-0 gap-2">
      {/* Logo */}
      <div className="flex items-center gap-2.5 shrink-0">
        <div className="flex items-center gap-1.5 text-primary font-bold text-base tracking-tight">
          <Code2 className="w-4 h-4" />
          <span className="hidden sm:inline">CodeHub</span>
        </div>
      </div>

      {/* Center — model selector (desktop) */}
      <div className="flex-1 flex items-center justify-center">
        <div className="hidden md:flex items-center gap-2">
          {models && models.length > 0 && (
            <ModelPicker
              models={models}
              value={effectiveModel}
              onChange={setSelectedModel}
              triggerClassName="w-[200px] h-8"
            />
          )}

          {aiFileContext && currentFileName && (
            <AiDropdown
              codeContext={aiFileContext}
              contextLabel={currentFileName}
              placeholder={`Ask AI about ${currentFileName}...`}
              variant="inline"
            />
          )}
        </div>

        {/* Mobile: show model name inline */}
        <div className="md:hidden flex items-center">
          {models && models.length > 0 && (
            <ModelPicker
              models={models}
              value={effectiveModel}
              onChange={setSelectedModel}
              triggerClassName="h-8 max-w-[160px]"
            />
          )}
        </div>
      </div>

      {/* Right actions */}
      <div className="flex items-center gap-1.5">
        {/* GitHub connect / status */}
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant={githubConnected ? "ghost" : "outline"}
              size="sm"
              className={`h-8 gap-1.5 text-xs hidden md:flex ${githubConnected ? "text-green-500 hover:text-green-500" : "border-border text-muted-foreground hover:text-foreground"}`}
              onClick={() => setSidebarTab("github")}
            >
              <Github className="w-3.5 h-3.5" />
              {githubConnected ? (
                <>
                  <CheckCircle2 className="w-3 h-3" />
                  <span>Connected</span>
                </>
              ) : (
                <span>Connect GitHub</span>
              )}
            </Button>
          </TooltipTrigger>
          <TooltipContent className="text-xs">
            {githubConnected ? "GitHub connected — click to view repos" : "Connect your GitHub account"}
          </TooltipContent>
        </Tooltip>

        {/* Project Preview */}
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="sm"
              className="h-8 gap-1.5 text-xs text-muted-foreground hover:text-emerald-400 transition-colors"
              onClick={() => window.open("/api/files/serve/", "_blank")}
            >
              <Globe className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Preview</span>
            </Button>
          </TooltipTrigger>
          <TooltipContent className="text-xs">Open project preview in new tab</TooltipContent>
        </Tooltip>

        {/* Deploy */}
        <Button
          variant="outline"
          size="sm"
          className="h-8 gap-1.5 text-xs bg-primary/10 text-primary border-primary/20 hover:bg-primary/20 hover:text-primary transition-colors"
          onClick={() => {
            setBottomPanelTab("deploy");
            setBottomPanelOpen(true);
          }}
        >
          <Play className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Deploy</span>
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

        {/* Mobile menu (GitHub + AI assistant sheet) */}
        <div className="md:hidden">
          <Sheet>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" className="h-8 w-8">
                <Menu className="w-4 h-4" />
              </Button>
            </SheetTrigger>
            <SheetContent side="right" className="w-[min(calc(100vw-3rem),360px)] p-5">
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
      </div>
    </header>
  );
}
