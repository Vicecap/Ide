import React, { useState, useRef, useEffect, useMemo } from "react";
import { useWorkspaceStore } from "@/store/workspace";
import { useSendChatMessage, useListModels, useCreateChatSession, getListChatSessionsQueryKey, getGetChatSessionQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Bot, Send, Sparkles, X, FileCode, Loader2, Search, ChevronDown } from "lucide-react";
import { Badge } from "@/components/ui/badge";

interface AiDropdownProps {
  /** Content to automatically include as code context */
  codeContext?: string;
  /** Label shown in the context badge */
  contextLabel?: string;
  /** Placeholder text in the prompt textarea */
  placeholder?: string;
  /** Variant: "button" shows a full button, "icon" shows just the icon */
  variant?: "button" | "icon" | "inline";
  /** className for the trigger */
  className?: string;
  /** Optional default prompt to pre-fill */
  defaultPrompt?: string;
}

export function AiDropdown({
  codeContext,
  contextLabel,
  placeholder = "Ask AI anything...",
  variant = "button",
  className = "",
  defaultPrompt = "",
}: AiDropdownProps) {
  const {
    selectedModel,
    setSelectedModel,
    setBottomPanelOpen,
    setBottomPanelTab,
    activeChatSessionId,
    setActiveChatSessionId,
  } = useWorkspaceStore();

  const { data: models } = useListModels();
  const { mutate: sendMessage, isPending } = useSendChatMessage();
  const { mutate: createSession } = useCreateChatSession();
  const queryClient = useQueryClient();

  const [open, setOpen] = useState(false);
  const [prompt, setPrompt] = useState(defaultPrompt);
  const [lastResponse, setLastResponse] = useState<string | null>(null);
  const [modelSearch, setModelSearch] = useState("");
  const [showModelList, setShowModelList] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const modelSearchRef = useRef<HTMLInputElement>(null);

  const filteredModels = useMemo(() => {
    if (!models) return [];
    if (!modelSearch.trim()) return models;
    const q = modelSearch.toLowerCase();
    return models.filter(m => m.name.toLowerCase().includes(q) || m.provider.toLowerCase().includes(q));
  }, [models, modelSearch]);

  const effectiveModel = selectedModel || models?.[0]?.id || "";

  useEffect(() => {
    if (open) {
      setTimeout(() => textareaRef.current?.focus(), 100);
    }
  }, [open]);

  const handleSend = () => {
    if (!prompt.trim() || !effectiveModel) return;

    const doSend = (sessionId?: string) => {
      const msg = prompt;
      setPrompt("");
      sendMessage(
        {
          data: {
            message: msg,
            model: effectiveModel,
            sessionId,
            codeContext,
          },
        },
        {
          onSuccess: (response) => {
            setLastResponse(response.content.slice(0, 300) + (response.content.length > 300 ? "…" : ""));
            if (response.sessionId) {
              setActiveChatSessionId(response.sessionId);
              queryClient.invalidateQueries({ queryKey: getGetChatSessionQueryKey(response.sessionId) });
              queryClient.invalidateQueries({ queryKey: getListChatSessionsQueryKey() });
            }
          },
        }
      );
    };

    if (!activeChatSessionId) {
      createSession(
        { data: { title: contextLabel ? `AI: ${contextLabel}` : "AI Assistant", model: effectiveModel } },
        { onSuccess: (s) => { setActiveChatSessionId(s.id); doSend(s.id); } }
      );
    } else {
      doSend(activeChatSessionId);
    }
  };

  const openFullChat = () => {
    setBottomPanelTab("chat");
    setBottomPanelOpen(true);
    setOpen(false);
  };

  const trigger =
    variant === "icon" ? (
      <Button
        variant="ghost"
        size="icon"
        className={`h-7 w-7 text-primary hover:bg-primary/10 hover:text-primary ${className}`}
        title="Ask AI"
      >
        <Sparkles className="w-3.5 h-3.5" />
      </Button>
    ) : variant === "inline" ? (
      <Button
        variant="ghost"
        size="sm"
        className={`h-7 gap-1.5 text-xs text-primary hover:bg-primary/10 hover:text-primary px-2 ${className}`}
      >
        <Sparkles className="w-3 h-3" />
        Ask AI
      </Button>
    ) : (
      <Button
        variant="outline"
        size="sm"
        className={`h-8 gap-1.5 text-xs border-primary/30 text-primary hover:bg-primary/10 hover:text-primary ${className}`}
      >
        <Bot className="w-3.5 h-3.5" />
        Ask AI
      </Button>
    );

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent
        className="w-[min(340px,calc(100vw-16px))] p-0 shadow-2xl border-border/60"
        align="start"
        sideOffset={6}
        collisionPadding={8}
        onInteractOutside={() => { setShowModelList(false); setModelSearch(""); }}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-3 py-2 border-b border-border bg-card/80">
          <div className="flex items-center gap-2">
            <Bot className="w-4 h-4 text-primary" />
            <span className="text-xs font-semibold text-foreground">AI Assistant</span>
          </div>
          <Button variant="ghost" size="icon" className="h-5 w-5" onClick={() => setOpen(false)}>
            <X className="w-3 h-3" />
          </Button>
        </div>

        <div className="p-3 flex flex-col gap-2.5">
          {/* Model selector — searchable */}
          {models && models.length > 0 && (
            <div className="relative">
              <button
                className="w-full flex items-center justify-between gap-2 h-8 px-2.5 rounded-md border border-input bg-background text-xs hover:bg-accent transition-colors"
                onClick={() => {
                  setShowModelList(v => !v);
                  setTimeout(() => modelSearchRef.current?.focus(), 50);
                }}
              >
                <span className="truncate text-left">
                  {models.find(m => m.id === effectiveModel)?.name ?? "Select model"}
                </span>
                <ChevronDown className={`w-3 h-3 text-muted-foreground shrink-0 transition-transform ${showModelList ? "rotate-180" : ""}`} />
              </button>

              {showModelList && (
                <div className="absolute top-full left-0 right-0 mt-1 z-50 bg-popover border border-border rounded-lg shadow-xl overflow-hidden">
                  <div className="p-1.5 border-b border-border">
                    <div className="flex items-center gap-1.5 px-2 bg-muted/50 rounded-md">
                      <Search className="w-3 h-3 text-muted-foreground shrink-0" />
                      <input
                        ref={modelSearchRef}
                        className="flex-1 bg-transparent text-xs py-1.5 outline-none placeholder:text-muted-foreground"
                        placeholder="Search models…"
                        value={modelSearch}
                        onChange={e => setModelSearch(e.target.value)}
                      />
                    </div>
                  </div>
                  <div className="max-h-48 overflow-y-auto">
                    {filteredModels.length === 0 ? (
                      <div className="text-xs text-muted-foreground text-center py-3">No models found</div>
                    ) : (
                      filteredModels.map(m => (
                        <button
                          key={m.id}
                          className={`w-full flex items-center gap-2 px-3 py-2 text-left text-xs hover:bg-accent transition-colors ${m.id === effectiveModel ? "bg-primary/10 text-primary" : ""}`}
                          onClick={() => { setSelectedModel(m.id); setShowModelList(false); setModelSearch(""); }}
                        >
                          <span className="text-muted-foreground w-16 shrink-0 truncate">{m.provider}</span>
                          <span className="truncate">{m.name}</span>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Context badge */}
          {codeContext && contextLabel && (
            <div className="flex items-center gap-1.5">
              <FileCode className="w-3 h-3 text-muted-foreground" />
              <Badge variant="secondary" className="text-xs py-0 font-mono">
                {contextLabel}
              </Badge>
              <span className="text-xs text-muted-foreground">attached</span>
            </div>
          )}

          {/* Prompt input */}
          <Textarea
            ref={textareaRef}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                handleSend();
              }
            }}
            placeholder={codeContext ? `Ask about ${contextLabel || "this file"}...` : placeholder}
            className="min-h-[70px] max-h-[150px] resize-none text-xs bg-background border-border/60"
          />

          {/* Last response preview */}
          {lastResponse && (
            <div className="rounded-md bg-muted/50 px-3 py-2 text-xs text-muted-foreground border border-border/40 max-h-[100px] overflow-y-auto whitespace-pre-wrap">
              {lastResponse}
            </div>
          )}

          {/* Actions */}
          <div className="flex items-center justify-between gap-2">
            <Button
              variant="ghost"
              size="sm"
              className="h-7 text-xs text-muted-foreground hover:text-foreground px-2"
              onClick={openFullChat}
            >
              Open full chat
            </Button>
            <Button
              size="sm"
              className="h-7 text-xs gap-1.5 px-3"
              onClick={handleSend}
              disabled={isPending || !prompt.trim() || !effectiveModel}
            >
              {isPending ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <Send className="w-3 h-3" />
              )}
              {isPending ? "Thinking..." : "Send"}
            </Button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
