import React, { useState } from "react";
import { useWorkspaceStore } from "@/store/workspace";
import { useListFiles, useCreateFile, getListFilesQueryKey, FileEntry } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ChevronRight, ChevronDown, File, Folder, Plus, FileText, Search, Github, FolderTree, Sparkles, Server } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogTrigger } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { AiDropdown } from "@/components/AiDropdown";
import { GitHubPanel } from "@/components/panels/GitHubPanel";
import { VpsBrowser } from "@/components/panels/VpsBrowser";
import { LocalBrowser } from "@/components/panels/LocalBrowser";

function getFileIcon(name: string) {
  if (name.endsWith(".ts") || name.endsWith(".tsx")) return <FileText className="w-4 h-4 text-blue-400" />;
  if (name.endsWith(".py")) return <FileText className="w-4 h-4 text-yellow-400" />;
  if (name.endsWith(".md")) return <FileText className="w-4 h-4 text-gray-400" />;
  if (name.endsWith(".json")) return <FileText className="w-4 h-4 text-orange-400" />;
  if (name.endsWith(".css") || name.endsWith(".scss")) return <FileText className="w-4 h-4 text-purple-400" />;
  if (name.endsWith(".html")) return <FileText className="w-4 h-4 text-red-400" />;
  if (name.endsWith(".js") || name.endsWith(".jsx")) return <FileText className="w-4 h-4 text-yellow-300" />;
  if (name.endsWith(".sql")) return <FileText className="w-4 h-4 text-cyan-400" />;
  if (name.endsWith(".rs")) return <FileText className="w-4 h-4 text-orange-500" />;
  if (name.endsWith(".go")) return <FileText className="w-4 h-4 text-cyan-300" />;
  return <File className="w-4 h-4 text-muted-foreground" />;
}

function FileTreeNode({ item, depth = 0 }: { item: FileEntry; depth?: number }) {
  const [expanded, setExpanded] = useState(false);
  const { openFile, activeFilePath, setBottomPanelOpen, setBottomPanelTab, setActiveTab } = useWorkspaceStore();
  const isDir = item.type === "directory";
  const [aiCtxOpen, setAiCtxOpen] = useState(false);

  const { data: subFiles } = useListFiles({ path: item.path }, { query: { enabled: expanded && isDir } });

  const handleAskAi = (e: React.MouseEvent) => {
    e.stopPropagation();
    setAiCtxOpen(true);
  };

  return (
    <div className="flex flex-col">
      <div className="relative group">
        <div
          className={`flex items-center gap-1.5 py-1 px-2 cursor-pointer hover:bg-accent/50 select-none text-sm transition-colors ${activeFilePath === item.path ? "bg-accent/30 text-accent-foreground" : "text-muted-foreground hover:text-foreground"}`}
        style={{ paddingLeft: `${Math.min(depth * 12 + 8, 48)}px` }}
          onClick={() => {
            if (isDir) setExpanded(!expanded);
            else {
              openFile(item.path);
              setActiveTab("editor");
            }
          }}
        >
          {isDir ? (
            <div className="w-4 h-4 flex items-center justify-center text-muted-foreground">
              {expanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
            </div>
          ) : (
            <div className="w-4" />
          )}
          {isDir ? <Folder className="w-4 h-4 text-blue-500" /> : getFileIcon(item.name)}
          <span className="truncate flex-1">{item.name}</span>
          {/* Modified file badge */}
          {!isDir && /\.modified\.[^.]+$/.test(item.name) && (
            <span className="shrink-0 text-[9px] font-semibold px-1 py-0.5 rounded bg-amber-500/15 text-amber-400 border border-amber-500/20 leading-none">
              MOD
            </span>
          )}

          {/* AI quick-ask — always visible on mobile (no hover), hover-only on desktop */}
          {!isDir && (
            <span
              onClick={handleAskAi}
              className="ml-auto shrink-0 text-primary hover:text-primary/80 transition-opacity"
              title="Ask AI about this file"
            >
              <Sparkles className="w-3 h-3" />
            </span>
          )}
        </div>

        {/* AI Dropdown portal for file context */}
        {aiCtxOpen && !isDir && (
          <div className="absolute right-0 top-0 z-50" onClick={(e) => e.stopPropagation()}>
            <AiDropdown
              contextLabel={item.name}
              placeholder={`Ask AI about ${item.name}...`}
              defaultPrompt={`Explain what ${item.name} does`}
              variant="icon"
              className="!opacity-100"
            />
          </div>
        )}
      </div>

      {expanded && isDir && subFiles && (
        <div className="flex flex-col">
          {subFiles.map((child) => (
            <FileTreeNode key={child.path} item={child} depth={depth + 1} />
          ))}
        </div>
      )}
    </div>
  );
}

export function Sidebar() {
  const { data: files } = useListFiles();
  const { mutate: createFile, isPending } = useCreateFile();
  const queryClient = useQueryClient();
  const { sidebarTab, setSidebarTab, aiFileContext, aiFileContextPath, githubConnected, vpsConnected } = useWorkspaceStore();
  const [isCreating, setIsCreating] = useState(false);
  const [newFileName, setNewFileName] = useState("");
  const [newFileType, setNewFileType] = useState<"file" | "directory">("file");
  const [search, setSearch] = useState("");

  const handleCreate = () => {
    if (!newFileName) return;
    const filePath = newFileName.startsWith("/") ? newFileName : `/${newFileName}`;
    createFile(
      { data: { path: filePath, type: newFileType } },
      {
        onSuccess: () => {
          setIsCreating(false);
          setNewFileName("");
          queryClient.invalidateQueries({ queryKey: getListFilesQueryKey() });
        },
      }
    );
  };

  const filteredFiles = files?.filter((f) => f.name.toLowerCase().includes(search.toLowerCase()));

return (
  <div className="fixed inset-y-0 left-0 w-[85%] max-w-xs border-border bg-sidebar flex flex-col overflow-hidden z-40">
      {/* Tab selector — no Tooltip on touch devices (causes sticky tooltips on mobile) */}
      <div className="flex border-b border-border">
        <button
          className={`flex-1 flex items-center justify-center gap-1.5 py-2.5 text-xs font-medium transition-colors border-b-2 ${sidebarTab === "explorer" ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}
          onClick={() => setSidebarTab("explorer")}
        >
          <FolderTree className="w-3.5 h-3.5" />
          <span>Explorer</span>
        </button>
        <button
          className={`flex-1 flex items-center justify-center gap-1.5 py-2.5 text-xs font-medium transition-colors border-b-2 ${sidebarTab === "github" ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}
          onClick={() => setSidebarTab("github")}
        >
          <Github className="w-3.5 h-3.5" />
          <span>GitHub</span>
          {githubConnected && <span className="w-1.5 h-1.5 rounded-full bg-green-500" />}
        </button>
        <button
          className={`flex-1 flex items-center justify-center gap-1.5 py-2.5 text-xs font-medium transition-colors border-b-2 ${sidebarTab === "vps" ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}
          onClick={() => setSidebarTab("vps")}
        >
          <Server className="w-3.5 h-3.5" />
          <span>VPS</span>
          {vpsConnected && <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />}
        </button>
      </div>

      {sidebarTab === "explorer" ? (
        <>
          {/* Explorer header */}
          <div className="p-3 border-b border-border flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-sidebar-foreground uppercase tracking-wider">Files</span>
              <div className="flex items-center gap-1">
                {/* AI ask about project */}
                <AiDropdown
                  codeContext={aiFileContext || undefined}
                  contextLabel={aiFileContextPath ? aiFileContextPath.split("/").pop() : undefined}
                  placeholder="Ask AI about your project..."
                  variant="icon"
                />

                {/* Create file/folder */}
                <Dialog open={isCreating} onOpenChange={setIsCreating}>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon" className="h-6 w-6">
                        <Plus className="w-4 h-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="text-xs">
                      <DropdownMenuItem onClick={() => { setNewFileType("file"); setIsCreating(true); }}>
                        New File
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => { setNewFileType("directory"); setIsCreating(true); }}>
                        New Folder
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                  <DialogContent className="w-[calc(100vw-2rem)]">
                    <DialogHeader>
                      <DialogTitle>Create New {newFileType === "file" ? "File" : "Folder"}</DialogTitle>
                    </DialogHeader>
                    <Input
                      value={newFileName}
                      onChange={(e) => setNewFileName(e.target.value)}
                      placeholder={newFileType === "file" ? "filename.ts" : "folder-name"}
                      autoFocus
                      onKeyDown={(e) => e.key === "Enter" && handleCreate()}
                    />
                    <DialogFooter>
                      <Button variant="outline" onClick={() => setIsCreating(false)}>
                        Cancel
                      </Button>
                      <Button onClick={handleCreate} disabled={isPending || !newFileName}>
                        Create
                      </Button>
                    </DialogFooter>
                  </DialogContent>
                </Dialog>
              </div>
            </div>

            {/* Search */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input
                className="h-7 pl-7 text-xs bg-background border-border/50"
                style={{ fontSize: "16px" }}
                placeholder="Search files..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>

          {/* File tree */}
          <ScrollArea className="flex-1">
            <div className="py-2">
              {filteredFiles?.map((file) => (
                <FileTreeNode key={file.path} item={file} />
              ))}
              {filteredFiles?.length === 0 && (
                <p className="text-xs text-muted-foreground text-center py-8">No files yet</p>
              )}
            </div>
          </ScrollArea>
        </>
      ) : sidebarTab === "github" ? (
        <GitHubPanel />
      ) : (
        /* VPS tab — split: Local on top, VPS files on bottom */
        <div className="flex flex-col flex-1 min-h-0 overflow-hidden">
          {/* Local runner@localhost — always shown */}
          <div className="flex flex-col" style={{ height: "45%" }}>
            <LocalBrowser />
          </div>

          {/* Divider */}
          <div className="flex items-center gap-2 px-3 py-1 bg-[#0d1117] border-y border-white/10 shrink-0">
            <Server className="w-3 h-3 text-emerald-400 shrink-0" />
            <span className="text-[10px] font-semibold text-emerald-400 uppercase tracking-wide">VPS Files</span>
          </div>

          {/* VPS browser — shown when connected */}
          <div className="flex flex-col flex-1 min-h-0">
            <VpsBrowser />
          </div>
        </div>
      )}
    </div>
  );
}
