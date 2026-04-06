import React, { useState, useRef, useEffect } from "react";
import { useWorkspaceStore } from "@/store/workspace";
import { 
  useSendChatMessage, 
  useListChatSessions, 
  useGetChatSession, 
  useCreateChatSession,
  getGetChatSessionQueryKey,
  getListChatSessionsQueryKey
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Textarea } from "@/components/ui/textarea";
import { Send, Bot, User, Copy, Plus, MessageSquare } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

export function ChatPanel() {
  const { selectedModel, activeChatSessionId, setActiveChatSessionId } = useWorkspaceStore();
  const { data: sessions } = useListChatSessions();
  const { data: currentSession } = useGetChatSession(
    activeChatSessionId || "", 
    { query: { enabled: !!activeChatSessionId, queryKey: getGetChatSessionQueryKey(activeChatSessionId || "") } }
  );
  
  const { mutate: sendMessage, isPending: isSending } = useSendChatMessage();
  const { mutate: createSession } = useCreateChatSession();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [input, setInput] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [currentSession?.messages]);

  const handleSend = () => {
    if (!input.trim() || !selectedModel) return;

    const doSend = (sessionId?: string) => {
      const messageText = input;
      setInput("");
      sendMessage(
        { data: { message: messageText, model: selectedModel, sessionId } },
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
          }
        }
      );
    };

    if (!activeChatSessionId) {
      createSession(
        { data: { title: "New Chat", model: selectedModel } },
        {
          onSuccess: (session) => {
            setActiveChatSessionId(session.id);
            doSend(session.id);
          }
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

  return (
    <div className="flex h-full w-full">
      {/* Sessions Sidebar */}
      <div className="w-48 border-r border-border bg-card/50 flex flex-col hidden sm:flex">
        <div className="p-2 border-b border-border flex justify-between items-center">
          <span className="text-xs font-medium text-muted-foreground uppercase">History</span>
          <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => setActiveChatSessionId(null)}>
            <Plus className="w-3.5 h-3.5" />
          </Button>
        </div>
        <ScrollArea className="flex-1">
          <div className="p-2 flex flex-col gap-1">
            {sessions?.map(session => (
              <button
                key={session.id}
                onClick={() => setActiveChatSessionId(session.id)}
                className={`text-left px-2 py-1.5 text-xs rounded-md truncate transition-colors flex items-center gap-2
                  ${activeChatSessionId === session.id ? 'bg-primary/10 text-primary font-medium' : 'text-muted-foreground hover:bg-accent'}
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
        <ScrollArea className="flex-1 p-4" ref={scrollRef}>
          <div className="flex flex-col gap-4 max-w-3xl mx-auto w-full">
            {!currentSession?.messages?.length ? (
              <div className="flex flex-col items-center justify-center h-full text-center text-muted-foreground py-10">
                <Bot className="w-12 h-12 mb-4 opacity-20" />
                <p>Start a conversation with AI.</p>
                <p className="text-sm opacity-60">Using model: {selectedModel}</p>
              </div>
            ) : (
              currentSession.messages.map((msg) => (
                <div 
                  key={msg.id} 
                  className={`flex gap-3 ${msg.role === 'user' ? 'flex-row-reverse' : ''}`}
                >
                  <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${msg.role === 'user' ? 'bg-primary text-primary-foreground' : 'bg-muted'}`}>
                    {msg.role === 'user' ? <User className="w-4 h-4" /> : <Bot className="w-4 h-4" />}
                  </div>
                  <div className={`rounded-xl px-4 py-2.5 max-w-[85%] text-sm ${msg.role === 'user' ? 'bg-primary text-primary-foreground' : 'bg-card border border-border shadow-sm'}`}>
                    <div className="whitespace-pre-wrap">{msg.content}</div>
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
                    <span className="w-1.5 h-1.5 bg-muted-foreground/40 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                    <span className="w-1.5 h-1.5 bg-muted-foreground/40 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                    <span className="w-1.5 h-1.5 bg-muted-foreground/40 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                  </div>
                </div>
              </div>
            )}
          </div>
        </ScrollArea>
        <div className="p-3 bg-card border-t border-border">
          <div className="relative max-w-3xl mx-auto flex items-end gap-2">
            <Textarea 
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Ask anything... (Shift+Enter for newline)"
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
