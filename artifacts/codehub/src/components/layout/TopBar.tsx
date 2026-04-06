import React from "react";
import { useTheme } from "@/App";
import { useWorkspaceStore } from "@/store/workspace";
import { useListModels } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Moon, Sun, Play, Menu, Code2, Github, CheckCircle2 } from "lucide-react";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { AiDropdown } from "@/components/AiDropdown";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Badge } from "@/components/ui/badge";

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

  // Group models by provider
  const modelsByProvider = React.useMemo(() => {
    if (!models) return {};
    return models.reduce<Record<string, typeof models>>((acc, m) => {
      const p = m.provider || "Other";
      if (!acc[p]) acc[p] = [];
      acc[p].push(m);
      return acc;
    }, {});
  }, [models]);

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

      {/* Center — model selector */}
      <div className="flex-1 flex items-center justify-center">
        <div className="hidden md:flex items-center gap-2">
          {models && (
            <Select value={selectedModel || models[0]?.id} onValueChange={setSelectedModel}>
              <SelectTrigger className="w-[200px] h-8 text-xs border-dashed">
                <SelectValue placeholder="Select model" />
              </SelectTrigger>
              <SelectContent className="max-h-[300px]">
                {Object.entries(modelsByProvider).map(([provider, provModels]) => (
                  <SelectGroup key={provider}>
                    <SelectLabel className="text-xs">{provider}</SelectLabel>
                    {provModels.map((m) => (
                      <SelectItem key={m.id} value={m.id} className="text-xs">
                        {m.name}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                ))}
              </SelectContent>
            </Select>
          )}

          {/* AI button — reads current file */}
          {aiFileContext && currentFileName && (
            <AiDropdown
              codeContext={aiFileContext}
              contextLabel={currentFileName}
              placeholder={`Ask AI about ${currentFileName}...`}
              variant="inline"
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

        {/* Mobile menu */}
        <div className="md:hidden">
          <Sheet>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" className="h-8 w-8">
                <Menu className="w-4 h-4" />
              </Button>
            </SheetTrigger>
            <SheetContent side="right" className="w-[300px]">
              <div className="flex flex-col gap-4 py-4">
                <div className="text-sm font-semibold">AI Model</div>
                {models && (
                  <Select value={selectedModel || models[0]?.id} onValueChange={setSelectedModel}>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Select model" />
                    </SelectTrigger>
                    <SelectContent>
                      {models.map((m) => (
                        <SelectItem key={m.id} value={m.id} className="text-xs">
                          {m.provider}: {m.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}

                <div className="text-sm font-semibold">GitHub</div>
                <Button
                  variant="outline"
                  className="gap-2 justify-start"
                  onClick={() => setSidebarTab("github")}
                >
                  <Github className="w-4 h-4" />
                  {githubConnected ? "View Repositories" : "Connect GitHub"}
                  {githubConnected && <Badge variant="secondary" className="ml-auto text-xs">Connected</Badge>}
                </Button>

                {aiFileContext && (
                  <>
                    <div className="text-sm font-semibold">AI Assistant</div>
                    <AiDropdown
                      codeContext={aiFileContext}
                      contextLabel={currentFileName}
                      placeholder="Ask AI..."
                      variant="button"
                      className="w-full justify-start"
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
