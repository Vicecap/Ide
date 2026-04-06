import React from "react";
import { useTheme } from "@/App";
import { useWorkspaceStore } from "@/store/workspace";
import { useListModels } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Moon, Sun, Play, Menu, Code2 } from "lucide-react";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";

export function TopBar() {
  const { theme, setTheme } = useTheme();
  const { selectedModel, setSelectedModel, setBottomPanelOpen, setBottomPanelTab } = useWorkspaceStore();
  const { data: models } = useListModels();

  return (
    <header className="h-12 border-b border-border bg-card flex items-center justify-between px-4 shrink-0">
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-2 text-primary font-bold text-lg tracking-tight">
          <Code2 className="w-5 h-5" />
          CodeHub
        </div>
      </div>

      <div className="flex items-center gap-2">
        <div className="hidden md:flex items-center gap-2 mr-2">
          {models && (
            <Select value={selectedModel || models[0]?.id} onValueChange={setSelectedModel}>
              <SelectTrigger className="w-[180px] h-8 text-xs border-dashed">
                <SelectValue placeholder="Select model" />
              </SelectTrigger>
              <SelectContent>
                {models.map((model) => (
                  <SelectItem key={model.id} value={model.id} className="text-xs">
                    {model.provider}: {model.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>

        <Button 
          variant="outline" 
          size="sm" 
          className="h-8 gap-1.5 text-xs bg-primary/10 text-primary border-primary/20 hover:bg-primary/20 hover:text-primary transition-colors"
          onClick={() => {
            setBottomPanelTab('deploy');
            setBottomPanelOpen(true);
          }}
        >
          <Play className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Deploy</span>
        </Button>

        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 text-muted-foreground hover:text-foreground"
          onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
        >
          {theme === "dark" ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </Button>

        <div className="md:hidden">
           <Sheet>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" className="h-8 w-8">
                <Menu className="w-4 h-4" />
              </Button>
            </SheetTrigger>
            <SheetContent side="right">
              <div className="flex flex-col gap-4 py-4">
                <div className="text-sm font-medium text-muted-foreground">Settings</div>
                {models && (
                  <Select value={selectedModel || models[0]?.id} onValueChange={setSelectedModel}>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Select model" />
                    </SelectTrigger>
                    <SelectContent>
                      {models.map((model) => (
                        <SelectItem key={model.id} value={model.id}>
                          {model.provider}: {model.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </div>
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
  );
}
