import React, { useMemo, useState, useEffect, useCallback } from "react";
import { cn } from "@/lib/utils";
import { useWorkspaceStore, VpsFile } from "@/store/workspace";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Folder, File, FileText, ChevronRight, ChevronDown,
  Server, RefreshCw, Search, Loader2, Wifi, Terminal,
} from "lucide-react";

function getFileIcon(name: string) {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  if (["ts", "tsx"].includes(ext)) return <FileText className="w-3.5 h-3.5 text-blue-400 shrink-0" />;
  if (["js", "jsx", "mjs"].includes(ext)) return <FileText className="w-3.5 h-3.5 text-yellow-300 shrink-0" />;
  if (ext === "py") return <FileText className="w-3.5 h-3.5 text-yellow-400 shrink-0" />;
  if (["css", "scss"].includes(ext)) return <FileText className="w-3.5 h-3.5 text-purple-400 shrink-0" />;
  if (ext === "html") return <FileText className="w-3.5 h-3.5 text-red-400 shrink-0" />;
  if (["json", "yaml", "yml"].includes(ext)) return <FileText className="w-3.5 h-3.5 text-orange-400 shrink-0" />;
  if (["md", "txt"].includes(ext)) return <FileText className="w-3.5 h-3.5 text-gray-400 shrink-0" />;
  if (["sh", "bash", "zsh"].includes(ext)) return <FileText className="w-3.5 h-3.5 text-green-400 shrink-0" />;
  if (["rs", "go", "php", "rb"].includes(ext)) return <FileText className="w-3.5 h-3.5 text-orange-500 shrink-0" />;
  if (["sql"].includes(ext)) return <FileText className="w-3.5 h-3.5 text-cyan-400 shrink-0" />;
  if (["conf", "env", "ini", "cfg"].includes(ext)) return <FileText className="w-3.5 h-3.5 text-yellow-600 shrink-0" />;
  return <File className="w-3.5 h-3.5 text-muted-foreground shrink-0" />;
}

// Build a tree structure from flat file paths
interface TreeNode {
  name: string;
  path: string;
  isDir: boolean;
  children: TreeNode[];
}

function buildTree(files: VpsFile[]): TreeNode[] {
  const root: TreeNode[] = [];
  const map: Record<string, TreeNode> = {};

  const sortedFiles = [...files].sort((a, b) => a.path.localeCompare(b.path));

  for (const file of sortedFiles) {
    const node: TreeNode = {
      name: file.name,
      path: file.path,
      isDir: file.isDir,
      children: [],
    };
    map[file.path] = node;

    // Find parent
    const parentPath = file.path.substring(0, file.path.lastIndexOf("/"));
    if (!parentPath || !map[parentPath]) {
      root.push(node);
    } else {
      map[parentPath].children.push(node);
    }
  }

  return root;
}

function TreeNodeRow({
  node, depth = 0, onFileClick, loadingPath,
}: {
  node: TreeNode; depth?: number; onFileClick: (path: string) => void; loadingPath: string | null;
}) {
  const [expanded, setExpanded] = useState(depth < 2);
  const { activeFilePath } = useWorkspaceStore();
  const isActive = activeFilePath === node.path;
  const isLoading = loadingPath === node.path;

  return (
    <div>
      <div
        className={`flex items-center gap-1.5 py-0.5 px-2 cursor-pointer text-xs transition-colors group
          ${isActive ? "bg-primary/15 text-primary" : "hover:bg-accent/40 text-muted-foreground hover:text-foreground"}`}
        style={{ paddingLeft: `${depth * 12 + 8}px` }}
        onClick={() => {
          if (node.isDir) setExpanded((v) => !v);
          else onFileClick(node.path);
        }}
      >
        {node.isDir ? (
          <div className="w-3.5 h-3.5 flex items-center justify-center shrink-0 text-muted-foreground">
            {expanded ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
          </div>
        ) : (
          <div className="w-3.5" />
        )}
        {node.isDir
          ? <Folder className="w-3.5 h-3.5 text-blue-400 shrink-0" />
          : getFileIcon(node.name)}
        <span className="truncate flex-1 font-mono">{node.name}</span>
        {isLoading && <Loader2 className="w-3 h-3 animate-spin text-primary shrink-0" />}
      </div>
      {node.isDir && expanded && node.children.length > 0 && (
        <div>
          {node.children
            .sort((a, b) => {
              if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
              return a.name.localeCompare(b.name);
            })
            .map((child) => (
              <TreeNodeRow
                key={child.path}
                node={child}
                depth={depth + 1}
                onFileClick={onFileClick}
                loadingPath={loadingPath}
              />
            ))}
        </div>
      )}
    </div>
  );
}

export function VpsBrowser() {
  const {
    vpsConnected, vpsHost, vpsFiles, vpsFileContents,
    requestVpsFile, openFile, setAiFileContext, setActiveTab,
    setBottomPanelOpen, setBottomPanelTab,
  } = useWorkspaceStore();

  const [search, setSearch] = useState("");
  const [loadingPath, setLoadingPath] = useState<string | null>(null);

  // When a VPS file content is received, open it in the editor
  const prevContentsRef = React.useRef<Record<string, string>>({});

  useEffect(() => {
    const prev = prevContentsRef.current;
    for (const path of Object.keys(vpsFileContents)) {
      if (vpsFileContents[path] !== prev[path]) {
        // New content arrived
        const content = vpsFileContents[path];
        openFile(path, true);
        setAiFileContext(content, path);
        setActiveTab("editor");
        setLoadingPath(null);
        break;
      }
    }
    prevContentsRef.current = { ...vpsFileContents };
  }, [vpsFileContents, openFile, setAiFileContext, setActiveTab]);

  const handleFileClick = (path: string) => {
    setLoadingPath(path);
    requestVpsFile(path);
  };

  const [refreshing, setRefreshing] = useState(false);

  const handleRefresh = () => {
    const { vpsSendMessage } = useWorkspaceStore.getState();
    if (vpsSendMessage) {
      setRefreshing(true);
      vpsSendMessage({ type: "vps_list_files", path: "/" });
      setTimeout(() => setRefreshing(false), 2000);
    }
  };

  const filtered = useMemo(() => {
    if (!search.trim()) return vpsFiles;
    const q = search.toLowerCase();
    return vpsFiles.filter((f) => f.path.toLowerCase().includes(q) || f.name.toLowerCase().includes(q));
  }, [vpsFiles, search]);

  const tree = useMemo(() => buildTree(filtered), [filtered]);

  if (!vpsConnected) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-4 p-6 text-center">
        <div className="w-14 h-14 rounded-2xl bg-muted flex items-center justify-center">
          <Server className="w-7 h-7 text-muted-foreground" />
        </div>
        <div>
          <p className="text-sm font-medium">No VPS connected</p>
          <p className="text-xs text-muted-foreground mt-1">
            SSH into a VPS from the Terminal tab to browse and edit its files here.
          </p>
        </div>
        <Button size="sm" variant="outline" className="gap-2" onClick={() => {
          setActiveTab("terminal");
          setBottomPanelTab("terminal");
          setBottomPanelOpen(true);
        }}>
          <Wifi className="w-3.5 h-3.5" /> Open Terminal
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center gap-2 px-3 py-2 border-b border-border bg-card/50">
        <Server className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
        <span className="text-xs font-medium text-emerald-400 truncate flex-1 font-mono">{vpsHost}</span>
        <Button variant="ghost" size="icon" className="h-6 w-6" onClick={handleRefresh} title="Refresh VPS file tree">
          <RefreshCw className={cn("w-3 h-3 transition-all", refreshing && "animate-spin text-primary")} />
        </Button>
      </div>

      {/* Search */}
      <div className="p-2 border-b border-border">
        <div className="relative">
          <Search className="w-3 h-3 absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="h-7 pl-6 text-xs font-mono"
            style={{ fontSize: "16px" }}
            placeholder="Filter files…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      {vpsFiles.length === 0 ? (
        <div className="flex items-center justify-center flex-1 gap-2 text-muted-foreground text-xs">
          <Loader2 className="w-4 h-4 animate-spin" />
          Listing VPS files…
        </div>
      ) : (
        <ScrollArea className="flex-1">
          <div className="py-1">
            {tree.map((node) => (
              <TreeNodeRow
                key={node.path}
                node={node}
                depth={0}
                onFileClick={handleFileClick}
                loadingPath={loadingPath}
              />
            ))}
            {tree.length === 0 && (
              <div className="text-center py-8 text-xs text-muted-foreground">No files match</div>
            )}
          </div>
        </ScrollArea>
      )}

      <div className="px-3 py-1.5 border-t border-border text-xs text-muted-foreground flex items-center gap-1.5">
        <File className="w-3 h-3" />
        {vpsFiles.filter((f) => !f.isDir).length} files · Click to open in editor
      </div>
    </div>
  );
}
