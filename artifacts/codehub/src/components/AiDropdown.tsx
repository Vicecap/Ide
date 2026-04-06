import React, { useState, useRef, useEffect } from "react";
import { useWorkspaceStore } from "@/store/workspace";
import { useSendChatMessage, useListModels, useCreateChatSession, getListChatSessionsQueryKey, getGetChatSessionQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Bot, Send, Sparkles, X, FileCode, Loader2 } from "lucide-react";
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
  const textareaRef = useRef<HTMLTextAreaElement>(null);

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
        className="w-[340px] p-0 shadow-2xl border-border/60"
        align="start"
        sideOffset={6}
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
          {/* Model selector */}
          {models && models.length > 0 && (
            <Select value={effectiveModel} onValueChange={setSelectedModel}>
              <SelectTrigger className="h-7 text-xs">
                <SelectValue placeholder="Select model" />
              </SelectTrigger>
              <SelectContent>
                {models.map((m) => (
                  <SelectItem key={m.id} value={m.id} className="text-xs">
                    <span className="text-muted-foreground">{m.provider}:</span> {m.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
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
