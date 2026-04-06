import React, { useState } from "react";
import { useWorkspaceStore } from "@/store/workspace";
import { useListFiles, useCreateFile, getListFilesQueryKey, FileEntry } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ChevronRight, ChevronDown, File, Folder, Plus, FileText, Search } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogTrigger } from "@/components/ui/dialog";

function getFileIcon(name: string) {
  if (name.endsWith('.ts') || name.endsWith('.tsx')) return <FileText className="w-4 h-4 text-blue-400" />;
  if (name.endsWith('.py')) return <FileText className="w-4 h-4 text-yellow-400" />;
  if (name.endsWith('.md')) return <FileText className="w-4 h-4 text-gray-400" />;
  if (name.endsWith('.json')) return <FileText className="w-4 h-4 text-orange-400" />;
  if (name.endsWith('.css')) return <FileText className="w-4 h-4 text-purple-400" />;
  if (name.endsWith('.html')) return <FileText className="w-4 h-4 text-red-400" />;
  return <File className="w-4 h-4 text-muted-foreground" />;
}

function FileTreeNode({ item, depth = 0 }: { item: FileEntry, depth?: number }) {
  const [expanded, setExpanded] = useState(false);
  const { openFile, activeFilePath } = useWorkspaceStore();
  const isDir = item.type === "directory";
  
  // Minimal sub-files fetching
  const { data: subFiles } = useListFiles({ path: item.path }, { query: { enabled: expanded && isDir }});

  return (
    <div className="flex flex-col">
      <div 
        className={`flex items-center gap-1.5 py-1 px-2 cursor-pointer hover:bg-accent/50 group select-none text-sm transition-colors ${activeFilePath === item.path ? 'bg-accent/30 text-accent-foreground' : 'text-muted-foreground hover:text-foreground'}`}
        style={{ paddingLeft: `${depth * 12 + 8}px` }}
        onClick={() => {
          if (isDir) {
            setExpanded(!expanded);
          } else {
            openFile(item.path);
          }
        }}
      >
        {isDir ? (
          <div className="w-4 h-4 flex items-center justify-center text-muted-foreground group-hover:text-foreground transition-colors">
            {expanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
          </div>
        ) : (
          <div className="w-4" />
        )}
        {isDir ? <Folder className="w-4 h-4 text-blue-500" /> : getFileIcon(item.name)}
        <span className="truncate">{item.name}</span>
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
  const [isCreating, setIsCreating] = useState(false);
  const [newFileName, setNewFileName] = useState("");
  const [search, setSearch] = useState("");

  const handleCreate = () => {
    if (!newFileName) return;
    createFile({ data: { path: newFileName, type: "file" } }, {
      onSuccess: () => {
        setIsCreating(false);
        setNewFileName("");
        queryClient.invalidateQueries({ queryKey: getListFilesQueryKey() });
      }
    });
  };

  const filteredFiles = files?.filter(f => f.name.toLowerCase().includes(search.toLowerCase()));

  return (
    <div className="w-64 border-r border-border bg-sidebar flex flex-col h-full">
      <div className="p-3 border-b border-border flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-sidebar-foreground uppercase tracking-wider">Explorer</span>
          <Dialog open={isCreating} onOpenChange={setIsCreating}>
            <DialogTrigger asChild>
              <Button variant="ghost" size="icon" className="h-6 w-6">
                <Plus className="w-4 h-4" />
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Create New File</DialogTitle>
              </DialogHeader>
              <Input 
                value={newFileName} 
                onChange={(e) => setNewFileName(e.target.value)} 
                placeholder="filename.ts"
                autoFocus
              />
              <DialogFooter>
                <Button variant="outline" onClick={() => setIsCreating(false)}>Cancel</Button>
                <Button onClick={handleCreate} disabled={isPending || !newFileName}>Create</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>
        <div className="relative">
          <Search className="w-3.5 h-3.5 absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input 
            className="h-7 pl-7 text-xs bg-background border-border/50" 
            placeholder="Search files..." 
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>
      <ScrollArea className="flex-1">
        <div className="py-2">
          {filteredFiles?.map((file) => (
            <FileTreeNode key={file.path} item={file} />
          ))}
        </div>
      </ScrollArea>
    </div>
  );
}
