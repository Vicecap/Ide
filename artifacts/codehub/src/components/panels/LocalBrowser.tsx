import React, { useState, useEffect, useCallback } from "react";
import { useWorkspaceStore } from "@/store/workspace";
import { cn } from "@/lib/utils";
import {
  Folder, File, FileText, ChevronRight, ChevronDown,
  RefreshCw, Search, Home, Loader2,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";

interface LocalFile {
  path: string;
  name: string;
  isDir: boolean;
  size: number;
  mtime: number;
}

function getFileIcon(name: string) {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  if (["ts", "tsx"].includes(ext)) return <FileText className="w-3.5 h-3.5 text-blue-400 shrink-0" />;
  if (["js", "jsx", "mjs"].includes(ext)) return <FileText className="w-3.5 h-3.5 text-yellow-300 shrink-0" />;
  if (ext === "py") return <FileText className="w-3.5 h-3.5 text-yellow-400 shrink-0" />;
  if (["css", "scss"].includes(ext)) return <FileText className="w-3.5 h-3.5 text-purple-400 shrink-0" />;
  if (ext === "html") return <FileText className="w-3.5 h-3.5 text-red-400 shrink-0" />;
  if (["json", "yaml", "yml", "toml"].includes(ext)) return <FileText className="w-3.5 h-3.5 text-orange-400 shrink-0" />;
  if (["md", "txt"].includes(ext)) return <FileText className="w-3.5 h-3.5 text-gray-400 shrink-0" />;
  if (["sh", "bash", "zsh"].includes(ext)) return <FileText className="w-3.5 h-3.5 text-green-400 shrink-0" />;
  if (["rs", "go", "php", "rb"].includes(ext)) return <FileText className="w-3.5 h-3.5 text-orange-500 shrink-0" />;
  if (["conf", "env", "ini", "cfg"].includes(ext)) return <FileText className="w-3.5 h-3.5 text-yellow-600 shrink-0" />;
  return <File className="w-3.5 h-3.5 text-muted-foreground shrink-0" />;
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}K`;
  return `${(bytes / 1024 / 1024).toFixed(1)}M`;
}

interface DirNodeProps {
  name: string;
  path: string;
  depth?: number;
  initialFiles?: LocalFile[];
  onFileOpen: (path: string, name: string) => void;
  base: string;
  defaultExpanded?: boolean;
}

function DirNode({ name, path, depth = 0, initialFiles, onFileOpen, base, defaultExpanded = false }: DirNodeProps) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [files, setFiles] = useState<LocalFile[] | null>(initialFiles ?? null);
  const [loading, setLoading] = useState(false);

  const loadDir = useCallback(async () => {
    if (files !== null && !loading) return;
    setLoading(true);
    try {
      const res = await fetch(`${base}/api/local-files?path=${encodeURIComponent(path)}`);
      const data = await res.json();
      setFiles(data.files ?? []);
    } catch {
      setFiles([]);
    } finally {
      setLoading(false);
    }
  }, [path, base, files, loading]);

  const handleToggle = () => {
    if (!expanded && files === null) loadDir();
    setExpanded(v => !v);
  };

  return (
    <div>
      <div
        className="flex items-center gap-1.5 py-0.5 px-2 cursor-pointer text-xs hover:bg-accent/40 text-muted-foreground hover:text-foreground transition-colors group"
        style={{ paddingLeft: `${depth * 12 + 8}px` }}
        onClick={handleToggle}
      >
        <div className="w-3.5 h-3.5 flex items-center justify-center shrink-0">
          {loading ? <Loader2 className="w-3 h-3 animate-spin" /> : expanded ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
        </div>
        <Folder className="w-3.5 h-3.5 text-blue-400 shrink-0" />
        <span className="truncate flex-1 font-mono">{name}</span>
      </div>
      {expanded && files && files.map(f =>
        f.isDir ? (
          <DirNode key={f.path} name={f.name} path={f.path} depth={depth + 1} onFileOpen={onFileOpen} base={base} />
        ) : (
          <FileRow key={f.path} file={f} depth={depth + 1} onFileOpen={onFileOpen} />
        )
      )}
    </div>
  );
}

function FileRow({ file, depth = 0, onFileOpen }: { file: LocalFile; depth?: number; onFileOpen: (path: string, name: string) => void }) {
  const { activeFilePath } = useWorkspaceStore();
  const isActive = activeFilePath === file.path;

  return (
    <div
      className={cn(
        "flex items-center gap-1.5 py-0.5 px-2 cursor-pointer text-xs transition-colors",
        isActive ? "bg-primary/15 text-primary" : "hover:bg-accent/40 text-muted-foreground hover:text-foreground"
      )}
      style={{ paddingLeft: `${depth * 12 + 8}px` }}
      onClick={() => onFileOpen(file.path, file.name)}
    >
      <div className="w-3.5" />
      {getFileIcon(file.name)}
      <span className="truncate flex-1 font-mono">{file.name}</span>
      <span className="text-[10px] text-muted-foreground/50 shrink-0">{formatSize(file.size)}</span>
    </div>
  );
}

export function LocalBrowser() {
  const { openFile, setAiFileContext, setActiveTab } = useWorkspaceStore();
  const [rootFiles, setRootFiles] = useState<LocalFile[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [currentPath, setCurrentPath] = useState("/home/runner/workspace");

  const base = (import.meta.env.BASE_URL ?? "").replace(/\/$/, "");

  const loadRoot = useCallback(async (p = currentPath) => {
    setLoading(true);
    try {
      const res = await fetch(`${base}/api/local-files?path=${encodeURIComponent(p)}`);
      const data = await res.json();
      if (data.path) setCurrentPath(data.path);
      setRootFiles(data.files ?? []);
    } catch {
      setRootFiles([]);
    } finally {
      setLoading(false);
    }
  }, [base, currentPath]);

  useEffect(() => { loadRoot(); }, []);

  const handleFileOpen = async (path: string, name: string) => {
    try {
      const res = await fetch(`${base}/api/local-files/read?path=${encodeURIComponent(path)}`);
      const data = await res.json();
      if (data.content !== undefined) {
        openFile(path);
        setAiFileContext(data.content, path);
        setActiveTab("editor");
      }
    } catch {}
  };

  const filtered = search.trim()
    ? (rootFiles ?? []).filter(f => f.name.toLowerCase().includes(search.toLowerCase()))
    : rootFiles ?? [];

  const displayPath = currentPath.replace("/home/runner/workspace", "~/workspace").replace("/home/runner", "~");

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* Header */}
      <div className="flex items-center gap-2 px-3 py-2 border-b border-border bg-card/50 shrink-0">
        <Home className="w-3.5 h-3.5 text-sky-400 shrink-0" />
        <span className="text-xs font-medium text-sky-400 truncate flex-1 font-mono" title={currentPath}>
          runner@localhost
        </span>
        <Button
          variant="ghost" size="icon" className="h-6 w-6 shrink-0"
          onClick={() => loadRoot(currentPath)}
          title="Refresh"
          disabled={loading}
        >
          <RefreshCw className={cn("w-3 h-3", loading && "animate-spin text-primary")} />
        </Button>
      </div>

      {/* Path breadcrumb */}
      <div className="px-3 py-1 border-b border-border/50 bg-[#0d1117]/50 shrink-0">
        <span className="text-[10px] text-white/30 font-mono">{displayPath}</span>
      </div>

      {/* Search */}
      <div className="p-2 border-b border-border shrink-0">
        <div className="relative">
          <Search className="w-3 h-3 absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="h-7 pl-6 text-xs font-mono"
            style={{ fontSize: "16px" }}
            placeholder="Filter files…"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>
      </div>

      {/* File tree */}
      <ScrollArea className="flex-1 min-h-0">
        {loading && !rootFiles ? (
          <div className="flex items-center justify-center py-6 gap-2 text-xs text-muted-foreground">
            <Loader2 className="w-4 h-4 animate-spin" /> Loading…
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-6 text-xs text-muted-foreground">
            {search ? "No files match" : "Empty directory"}
          </div>
        ) : (
          <div className="py-1">
            {filtered.map(f =>
              f.isDir ? (
                <DirNode key={f.path} name={f.name} path={f.path} depth={0} onFileOpen={handleFileOpen} base={base} />
              ) : (
                <FileRow key={f.path} file={f} depth={0} onFileOpen={handleFileOpen} />
              )
            )}
          </div>
        )}
      </ScrollArea>

      {/* Footer */}
      <div className="px-3 py-1.5 border-t border-border text-[10px] text-muted-foreground shrink-0 flex items-center gap-1.5">
        <File className="w-3 h-3" />
        {(rootFiles ?? []).filter(f => !f.isDir).length} files · Click to open in editor
      </div>
    </div>
  );
}
