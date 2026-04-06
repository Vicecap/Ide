import React, { useEffect, useRef, useState, useCallback } from "react";
import Editor from "@monaco-editor/react";
import { useWorkspaceStore } from "@/store/workspace";
import { useGetFileContent, useSaveFileContent, getGetFileContentQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { X, Save, Circle } from "lucide-react";
import { useTheme } from "@/App";
import { Button } from "@/components/ui/button";

export function EditorArea() {
  const { openFiles, activeFilePath, closeFile, openFile, setFileDirty } = useWorkspaceStore();
  const { theme } = useTheme();
  const queryClient = useQueryClient();
  
  const { data: fileData, isLoading } = useGetFileContent(
    { path: activeFilePath || "" },
    { query: { enabled: !!activeFilePath, queryKey: getGetFileContentQueryKey({ path: activeFilePath || "" }) } }
  );

  const { mutate: saveFile, isPending: isSaving } = useSaveFileContent();
  const [localContent, setLocalContent] = useState("");
  const initializedForPath = useRef<string | null>(null);

  useEffect(() => {
    if (fileData && activeFilePath && initializedForPath.current !== activeFilePath) {
      initializedForPath.current = activeFilePath;
      setLocalContent(fileData.content);
      setFileDirty(activeFilePath, false);
    }
  }, [fileData, activeFilePath, setFileDirty]);

  const handleEditorChange = (value: string | undefined) => {
    setLocalContent(value || "");
    if (activeFilePath && fileData && value !== fileData.content) {
      setFileDirty(activeFilePath, true);
    } else if (activeFilePath) {
      setFileDirty(activeFilePath, false);
    }
  };

  const handleSave = useCallback(() => {
    if (activeFilePath) {
      saveFile({ data: { path: activeFilePath, content: localContent } }, {
        onSuccess: () => {
          queryClient.setQueryData(getGetFileContentQueryKey({ path: activeFilePath }), (old: any) => 
            old ? { ...old, content: localContent } : old
          );
          setFileDirty(activeFilePath, false);
        }
      });
    }
  }, [activeFilePath, localContent, saveFile, queryClient, setFileDirty]);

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

  const activeFileObj = openFiles.find(f => f.path === activeFilePath);

  if (openFiles.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center bg-background text-muted-foreground/50">
        <div className="flex flex-col items-center gap-4">
          <div className="w-16 h-16 rounded-xl border-2 border-dashed border-muted-foreground/20 flex items-center justify-center">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-8 h-8 opacity-50"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line><polyline points="10 9 9 9 8 9"></polyline></svg>
          </div>
          <p>Select a file from the sidebar to start coding</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col min-w-0 bg-background">
      <div className="flex bg-card/50 border-b border-border overflow-x-auto hide-scrollbar">
        {openFiles.map((file) => {
          const isActive = file.path === activeFilePath;
          return (
            <div
              key={file.path}
              className={`flex items-center gap-2 px-3 py-2 text-sm border-r border-border min-w-max cursor-pointer transition-colors group relative
                ${isActive ? 'bg-background text-foreground' : 'text-muted-foreground hover:bg-background/50'}
              `}
              onClick={() => openFile(file.path)}
            >
              {isActive && (
                <div className="absolute top-0 left-0 right-0 h-0.5 bg-primary" />
              )}
              <span className="truncate max-w-[200px]">{file.path.split('/').pop()}</span>
              
              <div className="flex items-center w-4 h-4 justify-center">
                {file.isDirty ? (
                  <Circle className="w-2 h-2 fill-primary text-primary" />
                ) : (
                  <button 
                    className="opacity-0 group-hover:opacity-100 hover:bg-muted p-0.5 rounded-sm transition-all"
                    onClick={(e) => {
                      e.stopPropagation();
                      closeFile(file.path);
                    }}
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
      
      <div className="flex-1 relative">
        {isLoading && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-background/50 backdrop-blur-sm">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
          </div>
        )}
        <Editor
          height="100%"
          language={activeFilePath?.endsWith('.ts') || activeFilePath?.endsWith('.tsx') ? 'typescript' : 
                   activeFilePath?.endsWith('.py') ? 'python' : 
                   activeFilePath?.endsWith('.json') ? 'json' :
                   activeFilePath?.endsWith('.css') ? 'css' :
                   activeFilePath?.endsWith('.html') ? 'html' :
                   'markdown'}
          theme={theme === 'dark' ? 'vs-dark' : 'vs'}
          value={localContent}
          onChange={handleEditorChange}
          options={{
            minimap: { enabled: false },
            fontSize: 14,
            fontFamily: 'var(--app-font-mono)',
            lineHeight: 1.5,
            padding: { top: 16 },
            scrollBeyondLastLine: false,
            smoothScrolling: true,
            cursorBlinking: 'smooth',
            cursorSmoothCaretAnimation: 'on',
            formatOnPaste: true,
          }}
        />
        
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
      </div>
    </div>
  );
}
