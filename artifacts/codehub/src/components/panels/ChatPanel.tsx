import React, { useState, useRef, useEffect } from "react";
import { useWorkspaceStore } from "@/store/workspace";
import {
  useSendChatMessage,
  useListChatSessions,
  useGetChatSession,
  useCreateChatSession,
  useListModels,
  getGetChatSessionQueryKey,
  getListChatSessionsQueryKey,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Send, Bot, User, Copy, Plus, MessageSquare, FileCode, X } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

export function ChatPanel() {
  const { selectedModel, setSelectedModel, activeChatSessionId, setActiveChatSessionId, aiFileContext, aiFileContextPath } = useWorkspaceStore();
  const { data: sessions } = useListChatSessions();
  const { data: models } = useListModels();
  const { data: currentSession } = useGetChatSession(
    activeChatSessionId || "",
    { query: { enabled: !!activeChatSessionId, queryKey: getGetChatSessionQueryKey(activeChatSessionId || "") } }
  );

  const { mutate: sendMessage, isPending: isSending } = useSendChatMessage();
  const { mutate: createSession } = useCreateChatSession();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [input, setInput] = useState("");
  const [attachFile, setAttachFile] = useState(true);
  const scrollRef = useRef<HTMLDivElement>(null);

  const currentFileName = aiFileContextPath?.split("/").pop();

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

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [currentSession?.messages]);

  const effectiveContext = attachFile && aiFileContext ? aiFileContext : undefined;

  const handleSend = () => {
    if (!input.trim() || !selectedModel) return;

    const doSend = (sessionId?: string) => {
      const messageText = input;
      setInput("");
      sendMessage(
        {
          data: {
            message: messageText,
            model: selectedModel,
            sessionId,
            codeContext: effectiveContext,
          },
        },
        {
          onSuccess: (response) => {
            if (response.sessionId) {
              setActiveChatSessionId(response.sessionId);
              queryClient.invalidateQueries({ queryKey: getGetChatSessionQueryKey(response.sessionId) });
              queryClient.invalidateQueries({ queryKey: getListChatSessionsQueryKey() });
            }
          },
          onError: () => {
            toast({ title: "Error", description: "Failed to send message", variant: "destructive" });
          },
        }
      );
    };

    if (!activeChatSessionId) {
      createSession(
        { data: { title: currentFileName ? `Chat about ${currentFileName}` : "New Chat", model: selectedModel } },
        {
          onSuccess: (session) => {
            setActiveChatSessionId(session.id);
            doSend(session.id);
          },
        }
      );
    } else {
      doSend(activeChatSessionId);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const copyMessage = (content: string) => {
    navigator.clipboard.writeText(content);
    toast({ title: "Copied", description: "Message copied to clipboard" });
  };

  return (
    <div className="flex h-full w-full">
      {/* Sessions Sidebar */}
      <div className="w-48 border-r border-border bg-card/50 flex-col hidden sm:flex">
        <div className="p-2 border-b border-border flex justify-between items-center">
          <span className="text-xs font-medium text-muted-foreground uppercase">History</span>
          <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => setActiveChatSessionId(null)}>
            <Plus className="w-3.5 h-3.5" />
          </Button>
        </div>
        <ScrollArea className="flex-1">
          <div className="p-2 flex flex-col gap-1">
            {sessions?.map((session) => (
              <button
                key={session.id}
                onClick={() => setActiveChatSessionId(session.id)}
                className={`text-left px-2 py-1.5 text-xs rounded-md truncate transition-colors flex items-center gap-2
                  ${activeChatSessionId === session.id ? "bg-primary/10 text-primary font-medium" : "text-muted-foreground hover:bg-accent"}
                `}
              >
                <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{session.title}</span>
              </button>
            ))}
          </div>
        </ScrollArea>
      </div>

      {/* Chat Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Model + context bar */}
        <div className="flex items-center gap-2 px-3 py-1.5 border-b border-border bg-card/30">
          {models && (
            <Select value={selectedModel || models[0]?.id} onValueChange={setSelectedModel}>
              <SelectTrigger className="h-7 text-xs w-[180px] border-dashed">
                <SelectValue placeholder="Select model" />
              </SelectTrigger>
              <SelectContent className="max-h-[280px]">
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

          {/* File context toggle */}
          {aiFileContext && currentFileName && (
            <button
              onClick={() => setAttachFile(!attachFile)}
              className={`flex items-center gap-1.5 px-2 py-1 rounded-md text-xs transition-colors ${attachFile ? "bg-primary/10 text-primary border border-primary/20" : "text-muted-foreground border border-border/50"}`}
            >
              <FileCode className="w-3 h-3" />
              <span className="truncate max-w-[100px]">{currentFileName}</span>
              {attachFile && <X className="w-2.5 h-2.5 ml-0.5" />}
            </button>
          )}
        </div>

        <ScrollArea className="flex-1 p-4" ref={scrollRef}>
          <div className="flex flex-col gap-4 max-w-3xl mx-auto w-full">
            {!currentSession?.messages?.length ? (
              <div className="flex flex-col items-center justify-center h-full text-center text-muted-foreground py-10">
                <Bot className="w-12 h-12 mb-4 opacity-20" />
                <p className="text-sm">Start a conversation with AI.</p>
                {aiFileContext && currentFileName && (
                  <p className="text-xs opacity-60 mt-1 flex items-center gap-1">
                    <FileCode className="w-3 h-3" />
                    AI can see <strong>{currentFileName}</strong> — ask anything about it
                  </p>
                )}
                <p className="text-xs opacity-40 mt-1">Model: {selectedModel}</p>
              </div>
            ) : (
              currentSession.messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex gap-3 group ${msg.role === "user" ? "flex-row-reverse" : ""}`}
                >
                  <div
                    className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${msg.role === "user" ? "bg-primary text-primary-foreground" : "bg-muted"}`}
                  >
                    {msg.role === "user" ? <User className="w-4 h-4" /> : <Bot className="w-4 h-4" />}
                  </div>
                  <div className={`rounded-xl px-4 py-2.5 max-w-[85%] text-sm relative ${msg.role === "user" ? "bg-primary text-primary-foreground" : "bg-card border border-border shadow-sm"}`}>
                    <div className="whitespace-pre-wrap font-mono text-xs leading-relaxed">{msg.content}</div>
                    {msg.role === "assistant" && (
                      <button
                        className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity text-muted-foreground hover:text-foreground"
                        onClick={() => copyMessage(msg.content)}
                      >
                        <Copy className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
            {isSending && (
              <div className="flex gap-3">
                <div className="w-8 h-8 rounded-full bg-muted flex items-center justify-center shrink-0">
                  <Bot className="w-4 h-4 animate-pulse" />
                </div>
                <div className="rounded-xl px-4 py-2.5 bg-card border border-border shadow-sm text-sm">
                  <div className="flex gap-1.5 items-center h-5">
                    <span className="w-1.5 h-1.5 bg-muted-foreground/40 rounded-full animate-bounce" style={{ animationDelay: "0ms" }} />
                    <span className="w-1.5 h-1.5 bg-muted-foreground/40 rounded-full animate-bounce" style={{ animationDelay: "150ms" }} />
                    <span className="w-1.5 h-1.5 bg-muted-foreground/40 rounded-full animate-bounce" style={{ animationDelay: "300ms" }} />
                  </div>
                </div>
              </div>
            )}
          </div>
        </ScrollArea>

        {/* Input */}
        <div className="p-3 bg-card border-t border-border">
          {attachFile && aiFileContext && currentFileName && (
            <div className="flex items-center gap-1.5 mb-2 text-xs text-primary/70">
              <FileCode className="w-3 h-3" />
              <span>Sending with context: <strong>{currentFileName}</strong></span>
            </div>
          )}
          <div className="relative max-w-3xl mx-auto flex items-end gap-2">
            <Textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={
                attachFile && currentFileName
                  ? `Ask about ${currentFileName}... (Shift+Enter for newline)`
                  : "Ask anything... (Shift+Enter for newline)"
              }
              className="min-h-[60px] max-h-[200px] resize-none pr-12 text-sm bg-background"
            />
            <Button
              size="icon"
              className="absolute right-2 bottom-2 h-8 w-8"
              onClick={handleSend}
              disabled={isSending || !input.trim() || !selectedModel}
            >
              <Send className="w-4 h-4" />
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
