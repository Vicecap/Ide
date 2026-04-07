import React, { useEffect, useRef, useState, useCallback } from "react";
import Editor from "@monaco-editor/react";
import { useWorkspaceStore } from "@/store/workspace";
import { useGetFileContent, useSaveFileContent, getGetFileContentQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { X, Save, Circle, Sparkles, Copy, CheckCheck, WrapText, Server, Eye, ExternalLink } from "lucide-react";
import { useTheme } from "@/App";
import { Button } from "@/components/ui/button";
import { AiDropdown } from "@/components/AiDropdown";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

function getLanguage(path: string | null): string {
  if (!path) return "plaintext";
  if (path.endsWith(".ts") || path.endsWith(".tsx")) return "typescript";
  if (path.endsWith(".js") || path.endsWith(".jsx")) return "javascript";
  if (path.endsWith(".py")) return "python";
  if (path.endsWith(".json")) return "json";
  if (path.endsWith(".css") || path.endsWith(".scss")) return "css";
  if (path.endsWith(".html")) return "html";
  if (path.endsWith(".md")) return "markdown";
  if (path.endsWith(".sql")) return "sql";
  if (path.endsWith(".yaml") || path.endsWith(".yml")) return "yaml";
  if (path.endsWith(".rs")) return "rust";
  if (path.endsWith(".go")) return "go";
  if (path.endsWith(".sh") || path.endsWith(".bash")) return "shell";
  if (path.endsWith(".xml")) return "xml";
  return "plaintext";
}

export function EditorArea() {
  const { openFiles, activeFilePath, closeFile, openFile, setFileDirty, setAiFileContext, vpsFileContents, saveVpsFile } = useWorkspaceStore();
  const { theme } = useTheme();
  const queryClient = useQueryClient();
  const editorRef = useRef<unknown>(null);
  const [wordWrap, setWordWrap] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showPreviewDialog, setShowPreviewDialog] = useState(false);
  const [previewUrl, setPreviewUrl] = useState("");

  const isHtmlFile = activeFilePath?.endsWith(".html") || activeFilePath?.endsWith(".htm");

  const handlePreview = () => {
    if (isHtmlFile && activeFilePath) {
      // Serve via the API so relative assets and Replit proxy work correctly
      const previewHref = `/api/files/preview?path=${encodeURIComponent(activeFilePath)}`;
      window.open(previewHref, "_blank");
    } else {
      setShowPreviewDialog(true);
    }
  };

  const activeFileObj = openFiles.find(f => f.path === activeFilePath);
  const isVpsFile = activeFileObj?.isVps === true;

  const { data: fileData, isLoading } = useGetFileContent(
    { path: activeFilePath || "" },
    { query: { enabled: !!activeFilePath && !isVpsFile, queryKey: getGetFileContentQueryKey({ path: activeFilePath || "" }) } }
  );

  const { mutate: saveFile, isPending: isSaving } = useSaveFileContent();
  const [localContent, setLocalContent] = useState("");
  const initializedForPath = useRef<string | null>(null);

  // For regular files — load from API
  useEffect(() => {
    if (!isVpsFile && fileData && activeFilePath && initializedForPath.current !== activeFilePath) {
      initializedForPath.current = activeFilePath;
      setLocalContent(fileData.content);
      setFileDirty(activeFilePath, false);
      setAiFileContext(fileData.content, activeFilePath);
    }
  }, [fileData, activeFilePath, setFileDirty, setAiFileContext, isVpsFile]);

  // For VPS files — load from store when content arrives
  useEffect(() => {
    if (isVpsFile && activeFilePath && vpsFileContents[activeFilePath] !== undefined) {
      if (initializedForPath.current !== activeFilePath) {
        initializedForPath.current = activeFilePath;
        setLocalContent(vpsFileContents[activeFilePath]);
        setFileDirty(activeFilePath, false);
        setAiFileContext(vpsFileContents[activeFilePath], activeFilePath);
      }
    }
  }, [isVpsFile, activeFilePath, vpsFileContents, setFileDirty, setAiFileContext]);

  // Reset initialized ref when switching files
  useEffect(() => {
    initializedForPath.current = null;
  }, [activeFilePath]);

  // Keep AI context in sync as user types
  useEffect(() => {
    if (activeFilePath) {
      setAiFileContext(localContent, activeFilePath);
    }
  }, [localContent, activeFilePath, setAiFileContext]);

  const handleEditorChange = (value: string | undefined) => {
    setLocalContent(value || "");
    setFileDirty(activeFilePath || "", true);
  };

  const handleSave = useCallback(() => {
    if (!activeFilePath) return;

    if (isVpsFile) {
      saveVpsFile(activeFilePath, localContent);
      setFileDirty(activeFilePath, false);
    } else {
      saveFile({ data: { path: activeFilePath, content: localContent } }, {
        onSuccess: () => {
          queryClient.setQueryData(getGetFileContentQueryKey({ path: activeFilePath }), (old: unknown) => {
            if (old && typeof old === 'object') return { ...old as object, content: localContent };
            return old;
          });
          setFileDirty(activeFilePath, false);
        }
      });
    }
  }, [activeFilePath, localContent, saveFile, queryClient, setFileDirty, isVpsFile, saveVpsFile]);

  const handleCopyFile = () => {
    navigator.clipboard.writeText(localContent);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === "s" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        handleSave();
      }
    };
    document.addEventListener("keydown", down);
    return () => document.removeEventListener("keydown", down);
  }, [handleSave]);

  const fileName = activeFilePath?.split("/").pop() || "";

  if (openFiles.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center bg-background text-muted-foreground/50">
        <div className="flex flex-col items-center gap-4">
          <div className="w-16 h-16 rounded-xl border-2 border-dashed border-muted-foreground/20 flex items-center justify-center">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-8 h-8 opacity-50">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /><line x1="16" y1="13" x2="8" y2="13" /><line x1="16" y1="17" x2="8" y2="17" /><polyline points="10 9 9 9 8 9" />
            </svg>
          </div>
          <p className="text-sm">Select a file from the sidebar to start coding</p>
          <p className="text-xs opacity-50">Or ask AI to help you create something new</p>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col min-w-0 bg-background overflow-hidden">
      {/* Tabs */}
      <div className="flex bg-card/50 border-b border-border overflow-x-auto hide-scrollbar">
        {openFiles.map((file) => {
          const isActive = file.path === activeFilePath;
          return (
            <div
              key={file.path}
              className={`flex items-center gap-2 px-3 py-2 text-sm border-r border-border min-w-max cursor-pointer transition-colors group relative
                ${isActive ? "bg-background text-foreground" : "text-muted-foreground hover:bg-background/50"}
              `}
              onClick={() => openFile(file.path)}
            >
              {isActive && <div className="absolute top-0 left-0 right-0 h-0.5 bg-primary" />}
              {file.isVps && <Server className="w-3 h-3 text-emerald-400 shrink-0" />}
              <span className="truncate max-w-[200px]">{file.path.split("/").pop()}</span>
              <div className="flex items-center w-4 h-4 justify-center">
                {file.isDirty ? (
                  <Circle className="w-2 h-2 fill-primary text-primary" />
                ) : (
                  <button
                    className="opacity-0 group-hover:opacity-100 hover:bg-muted p-0.5 rounded-sm transition-all"
                    onClick={(e) => { e.stopPropagation(); closeFile(file.path); }}
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Editor toolbar */}
      {activeFilePath && (
        <div className="flex items-center justify-between px-3 py-1 border-b border-border bg-card/30 gap-2">
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground font-mono">{activeFilePath}</span>
            <span className="text-xs text-muted-foreground/40">·</span>
            <span className="text-xs text-muted-foreground/60">{getLanguage(activeFilePath)}</span>
          </div>
          <div className="flex items-center gap-1">
            {/* Word wrap toggle */}
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className={`h-6 w-6 ${wordWrap ? "text-primary bg-primary/10" : "text-muted-foreground"}`}
                  onClick={() => setWordWrap(!wordWrap)}
                >
                  <WrapText className="w-3 h-3" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom" className="text-xs">Word wrap</TooltipContent>
            </Tooltip>

            {/* Copy file */}
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="ghost" size="icon" className="h-6 w-6 text-muted-foreground" onClick={handleCopyFile}>
                  {copied ? <CheckCheck className="w-3 h-3 text-green-500" /> : <Copy className="w-3 h-3" />}
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom" className="text-xs">Copy file</TooltipContent>
            </Tooltip>

            {/* Live preview */}
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-6 w-6 text-muted-foreground hover:text-emerald-400"
                  onClick={handlePreview}
                >
                  <Eye className="w-3 h-3" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom" className="text-xs">
                {isHtmlFile ? "Preview HTML" : "Open preview URL"}
              </TooltipContent>
            </Tooltip>

            {/* AI Dropdown — reads full file */}
            <AiDropdown
              codeContext={localContent}
              contextLabel={fileName}
              placeholder={`Ask AI about ${fileName}...`}
              variant="inline"
            />
          </div>
        </div>
      )}

      {/* Preview URL dialog (non-HTML files) */}
      <Dialog open={showPreviewDialog} onOpenChange={setShowPreviewDialog}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-sm">
              <Eye className="w-4 h-4" />
              Live Preview
            </DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-3 py-2">
            <p className="text-xs text-muted-foreground">Enter the URL of your running app to preview it:</p>
            <Input
              placeholder="https://your-app.com or http://localhost:3000"
              value={previewUrl}
              onChange={(e) => setPreviewUrl(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && previewUrl.trim()) {
                  window.open(previewUrl.trim(), "_blank");
                  setShowPreviewDialog(false);
                }
              }}
              className="text-sm font-mono"
            />
          </div>
          <DialogFooter>
            <Button variant="ghost" size="sm" onClick={() => setShowPreviewDialog(false)}>Cancel</Button>
            <Button
              size="sm"
              className="gap-1.5"
              disabled={!previewUrl.trim()}
              onClick={() => {
                window.open(previewUrl.trim(), "_blank");
                setShowPreviewDialog(false);
              }}
            >
              <ExternalLink className="w-3 h-3" />
              Open
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Monaco editor */}
      <div className="flex-1 min-h-0 relative">
        {isLoading && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-background/50 backdrop-blur-sm">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
          </div>
        )}
        <Editor
          height="100%"
          language={getLanguage(activeFilePath)}
          theme={theme === "dark" ? "vs-dark" : "vs"}
          value={localContent}
          onChange={handleEditorChange}
          onMount={(editor) => { editorRef.current = editor; }}
          options={{
            minimap: { enabled: false },
            fontSize: 14,
            fontFamily: "var(--app-font-mono)",
            lineHeight: 1.5,
            padding: { top: 16 },
            scrollBeyondLastLine: false,
            smoothScrolling: true,
            cursorBlinking: "smooth",
            cursorSmoothCaretAnimation: "on",
            formatOnPaste: true,
            wordWrap: wordWrap ? "on" : "off",
          }}
        />

        {/* Floating save button */}
        {activeFileObj?.isDirty && (
          <Button
            size="icon"
            className="absolute bottom-4 right-6 shadow-lg rounded-full"
            onClick={handleSave}
            disabled={isSaving}
          >
            <Save className="w-4 h-4" />
          </Button>
        )}

        {/* Floating AI button (bottom-left corner) */}
        <div className="absolute bottom-4 left-4">
          <AiDropdown
            codeContext={localContent}
            contextLabel={fileName}
            placeholder={`Ask AI about ${fileName}...`}
            variant="button"
            className="shadow-lg"
          />
        </div>
      </div>
    </div>
  );
}
