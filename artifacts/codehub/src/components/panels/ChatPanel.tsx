import React, { useState, useRef, useEffect, useCallback } from "react";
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
import { useQueryClient, useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Textarea } from "@/components/ui/textarea";
import {
  Select, SelectContent, SelectGroup, SelectItem,
  SelectLabel, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Send, Bot, User, Copy, Check, Plus, MessageSquare, FileCode, X, Paperclip, ImageIcon, Video, Brain, Code2, Search, Wand2, ChevronDown, ChevronRight, Trash2, History, Eye, ExternalLink } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

interface AttachedMedia {
  dataUrl: string;   // base64 data URL
  type: "image" | "video";
  name: string;
  size: number;
}

function MediaPreview({ media, onRemove }: { media: AttachedMedia; onRemove: () => void }) {
  return (
    <div className="relative inline-flex items-center gap-1.5 bg-muted rounded-lg px-2 py-1.5 pr-8 max-w-[160px] group">
      {media.type === "image" ? (
        <img src={media.dataUrl} alt={media.name} className="w-8 h-8 object-cover rounded" />
      ) : (
        <div className="w-8 h-8 bg-primary/10 rounded flex items-center justify-center">
          <Video className="w-4 h-4 text-primary" />
        </div>
      )}
      <span className="text-xs text-muted-foreground truncate">{media.name}</span>
      <button
        onClick={onRemove}
        className="absolute right-1 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
      >
        <X className="w-3 h-3" />
      </button>
    </div>
  );
}

function ReasoningBlock({ text }: { text: string }) {
  const [open, setOpen] = React.useState(false);
  return (
    <div className="mb-2 border border-purple-500/20 rounded-lg overflow-hidden text-xs">
      <button
        onClick={() => setOpen(o => !o)}
        className="w-full flex items-center gap-1.5 px-3 py-2 bg-purple-500/10 text-purple-300 hover:bg-purple-500/15 transition-colors"
      >
        <Brain className="w-3 h-3 shrink-0" />
        <span className="font-medium">Reasoning</span>
        {open ? <ChevronDown className="w-3 h-3 ml-auto" /> : <ChevronRight className="w-3 h-3 ml-auto" />}
      </button>
      {open && (
        <div className="px-3 py-2 bg-purple-500/5 text-purple-200/70 whitespace-pre-wrap leading-relaxed">
          {text}
        </div>
      )}
    </div>
  );
}

function MessageContent({ content }: { content: string }) {
  // Handle model error sentinel
  if (content.startsWith("[MODEL_ERROR]")) {
    const msg = content.slice("[MODEL_ERROR]".length).trim();
    return (
      <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-amber-300 text-xs">
        <span className="text-base leading-none mt-0.5">⚠️</span>
        <span>{msg}</span>
      </div>
    );
  }

  // Extract reasoning stored with [REASONING]...[/REASONING] prefix
  let reasoning: string | null = null;
  let mainContent = content;
  const reasonMatch = content.match(/^\[REASONING\]([\s\S]*?)\[\/REASONING\]([\s\S]*)$/);
  if (reasonMatch) {
    reasoning = reasonMatch[1];
    mainContent = reasonMatch[2];
  }

  // Detect and render code blocks
  const parts = mainContent.split(/(```[\s\S]*?```)/g);
  return (
    <div className="space-y-1.5">
      {reasoning && <ReasoningBlock text={reasoning} />}
      {parts.map((part, i) => {
        if (part.startsWith("```")) {
          const lines = part.slice(3).split("\n");
          const lang = lines[0].trim();
          const code = lines.slice(1).join("\n").replace(/```$/, "").trim();
          return <CodeBlock key={i} lang={lang} code={code} />;
        }
        return <TextWithLinks key={i} text={part} />;
      })}
    </div>
  );
}

/** Renders a text segment with URLs turned into tappable blue links */
function TextWithLinks({ text }: { text: string }) {
  const nodes: React.ReactNode[] = [];
  const urlRegex = /https?:\/\/[^\s<>"'`)\]]+/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = urlRegex.exec(text)) !== null) {
    if (m.index > last) nodes.push(<span key={`t-${last}`} className="whitespace-pre-wrap">{text.slice(last, m.index)}</span>);
    // Strip trailing punctuation so "check https://foo.com." doesn't include the dot
    const url = m[0].replace(/[.,;:!?)]+$/, "");
    nodes.push(
      <a
        key={`u-${m.index}`}
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        onClick={e => e.stopPropagation()}
        className="text-cyan-400 underline underline-offset-2 break-all hover:text-cyan-300 active:text-cyan-200 transition-colors"
      >{url}</a>
    );
    last = m.index + url.length;
  }
  if (last < text.length) nodes.push(<span key={`t-${last}`} className="whitespace-pre-wrap">{text.slice(last)}</span>);
  return <>{nodes}</>;
}

/** Languages that can be meaningfully rendered in an iframe */
const PREVIEWABLE = new Set(["html", "css", "javascript", "js", "jsx", "ts", "tsx", "typescript", "svg"]);

/** Build an HTML srcdoc string from a code block so it renders in an iframe */
function buildSrcdoc(lang: string, code: string): string {
  const l = lang.toLowerCase();
  if (l === "svg") {
    return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>body{margin:0;display:flex;align-items:center;justify-content:center;min-height:100vh;background:#f5f5f5}</style></head><body>${code}</body></html>`;
  }
  if (l === "css") {
    return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>body{margin:24px;font-family:system-ui,sans-serif;background:#fff;color:#111}${code}</style></head><body><h1>Heading</h1><p>Paragraph text for CSS preview.</p><button>Button</button>&nbsp;<input placeholder="Input field"><br><br><a href="#">Anchor link</a><ul><li>List item 1</li><li>List item 2</li></ul></body></html>`;
  }
  if (["js", "jsx", "ts", "tsx", "javascript", "typescript"].includes(l)) {
    return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>body{margin:16px;font-family:monospace;font-size:13px;background:#1e1e2e;color:#cdd6f4}#out{white-space:pre-wrap;padding:8px;border:1px solid #313244;border-radius:6px;min-height:48px}</style></head><body><div id="out"></div><script>const _l=console.log.bind(console);console.log=(...a)=>{const el=document.getElementById('out');el.textContent+=a.map(x=>{try{return JSON.stringify(x,null,2)}catch{return String(x)}}).join(' ')+'\\n';_l(...a)};try{${code}}catch(e){document.getElementById('out').textContent='\\u274c '+e.message}</script></body></html>`;
  }
  // HTML (and fallback)
  return code;
}

function CodeBlock({ lang, code }: { lang: string; code: string }) {
  const [copied, setCopied] = React.useState(false);
  const [showPreview, setShowPreview] = React.useState(false);
  const canPreview = PREVIEWABLE.has(lang.toLowerCase()) || lang === "";

  const handleCopy = () => {
    navigator.clipboard.writeText(code).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    }).catch(() => {});
  };

  const srcdoc = React.useMemo(() => showPreview ? buildSrcdoc(lang, code) : "", [showPreview, lang, code]);

  return (
    <>
      <div className="relative group rounded-md border border-white/10 bg-black/30 overflow-hidden">
        {/* Header bar */}
        <div className="flex items-center justify-between px-3 py-1 border-b border-white/10 bg-white/5">
          <span className="text-[10px] text-primary/60 font-sans font-medium uppercase tracking-wider">
            {lang || "code"}
          </span>
          <div className="flex items-center gap-1">
            {canPreview && (
              <button
                onClick={() => setShowPreview(true)}
                className="flex items-center gap-1 text-[10px] text-white/50 hover:text-white/90 transition-colors px-1.5 py-0.5 rounded hover:bg-white/10 active:bg-white/20"
                title="Preview code"
              >
                <Eye className="w-3 h-3" /><span>Preview</span>
              </button>
            )}
            <button
              onClick={handleCopy}
              className="flex items-center gap-1 text-[10px] text-white/50 hover:text-white/90 transition-colors px-1.5 py-0.5 rounded hover:bg-white/10 active:bg-white/20"
              title="Copy code"
            >
              {copied
                ? <><Check className="w-3 h-3 text-emerald-400" /><span className="text-emerald-400">Copied</span></>
                : <><Copy className="w-3 h-3" /><span>Copy</span></>}
            </button>
          </div>
        </div>
        <pre className="p-3 text-xs overflow-x-auto"><code>{code}</code></pre>
      </div>

      {/* Preview dialog */}
      <Dialog open={showPreview} onOpenChange={setShowPreview}>
        <DialogContent className="w-[calc(100vw-1rem)] sm:max-w-4xl h-[88dvh] flex flex-col p-0 gap-0">
          <DialogHeader className="flex flex-row items-center justify-between px-4 py-2.5 border-b border-border shrink-0">
            <DialogTitle className="text-sm font-medium flex items-center gap-2">
              <Eye className="w-4 h-4 text-primary" />
              Preview — <span className="text-primary font-mono">{lang || "html"}</span>
            </DialogTitle>
            <div className="flex items-center gap-1 mr-7">
              <button
                onClick={handleCopy}
                className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground px-2 py-1 rounded hover:bg-accent transition-colors"
                title="Copy code"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? "Copied" : "Copy"}
              </button>
              <button
                onClick={() => {
                  const blob = new Blob([srcdoc], { type: "text/html" });
                  const url = URL.createObjectURL(blob);
                  window.open(url, "_blank");
                  setTimeout(() => URL.revokeObjectURL(url), 5000);
                }}
                className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground px-2 py-1 rounded hover:bg-accent transition-colors"
                title="Open in new tab"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Open
              </button>
            </div>
          </DialogHeader>
          <div className="flex-1 bg-white overflow-hidden">
            <iframe
              srcDoc={srcdoc}
              className="w-full h-full border-none"
              title="Code Preview"
              sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-modals"
            />
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function ChatPanel() {
  const {
    selectedModel, setSelectedModel,
    activeChatSessionId, setActiveChatSessionId,
    aiFileContext, aiFileContextPath,
  } = useWorkspaceStore();

  const { data: sessions } = useListChatSessions();
  const { data: models } = useListModels();

  // Live model health status — updated server-side as users chat
  const { data: modelStatuses, refetch: refetchStatuses } = useQuery<Record<string, "ok" | "fail" | "unknown">>({
    queryKey: ["model-statuses"],
    queryFn: async () => {
      const r = await fetch("/api/models/status");
      return r.json() as Promise<Record<string, "ok" | "fail" | "unknown">>;
    },
    refetchInterval: 30_000,
    staleTime: 15_000,
  });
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
  const [attachedMedia, setAttachedMedia] = useState<AttachedMedia[]>([]);
  const [chatMode, setChatMode] = useState<"normal" | "thinking" | "code" | "search">("normal");
  const [isGeneratingImage, setIsGeneratingImage] = useState(false);
  const [generatedImages, setGeneratedImages] = useState<{ url: string; prompt: string }[]>([]);
  const [pendingUserMsg, setPendingUserMsg] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [showMobileHistory, setShowMobileHistory] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [renameSessionId, setRenameSessionId] = useState<string | null>(null);
  const [renameTitle, setRenameTitle] = useState("");
  const renameInputRef = useRef<HTMLInputElement>(null);

  const handleDeleteSession = useCallback(async (sessionId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    await fetch(`/api/chat/sessions/${sessionId}`, { method: "DELETE" });
    if (activeChatSessionId === sessionId) setActiveChatSessionId(null);
    queryClient.invalidateQueries({ queryKey: getListChatSessionsQueryKey() });
  }, [activeChatSessionId, setActiveChatSessionId, queryClient]);

  const startRename = useCallback((sessionId: string, currentTitle: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setRenameSessionId(sessionId);
    setRenameTitle(currentTitle);
    setTimeout(() => { renameInputRef.current?.select(); }, 30);
  }, []);

  const commitRename = useCallback(async (sessionId: string, newTitle: string) => {
    setRenameSessionId(null);
    if (!newTitle.trim()) return;
    await fetch(`/api/chat/sessions/${sessionId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: newTitle.trim() }),
    });
    queryClient.invalidateQueries({ queryKey: getListChatSessionsQueryKey() });
  }, [queryClient]);

  const handleClearAll = useCallback(async () => {
    if (!confirmClear) { setConfirmClear(true); return; }
    await fetch("/api/chat/sessions", { method: "DELETE" });
    setActiveChatSessionId(null);
    setConfirmClear(false);
    queryClient.invalidateQueries({ queryKey: getListChatSessionsQueryKey() });
    toast({ title: "History cleared", description: "All chat sessions deleted" });
  }, [confirmClear, setActiveChatSessionId, queryClient, toast]);

  const currentFileName = aiFileContextPath?.split("/").pop();

  const modelsByProvider = React.useMemo(() => {
    if (!models) return {} as Record<string, typeof models>;
    return (models as Array<{ id: string; provider?: string; name: string }>).reduce<
      Record<string, Array<{ id: string; provider?: string; name: string }>>
    >((acc, m) => {
      const p = m.provider || "Other";
      if (!acc[p]) acc[p] = [];
      acc[p].push(m);
      return acc;
    }, {});
  }, [models]);

  // Determine if selected model supports vision
  const selectedModelData = React.useMemo(() => {
    if (!models || !selectedModel) return null;
    return (models as Array<{ id: string; vision?: boolean }>).find((m) => m.id === selectedModel);
  }, [models, selectedModel]);

  // Auto-select the most recent session when sessions first load
  // and no session is already active (e.g. on first open / page refresh)
  const autoSelectedRef = useRef(false);
  useEffect(() => {
    if (autoSelectedRef.current) return;
    const list = sessions as Array<{ id: string }> | undefined;
    if (list && list.length > 0 && !activeChatSessionId) {
      autoSelectedRef.current = true;
      setActiveChatSessionId(list[0].id); // list[0] is most recent (API returns DESC)
    }
  }, [sessions, activeChatSessionId, setActiveChatSessionId]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [currentSession?.messages, isSending]);

  const effectiveContext = attachFile && aiFileContext ? aiFileContext : undefined;

  const handleFileSelect = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;

    files.forEach((file) => {
      if (file.size > 10 * 1024 * 1024) {
        toast({ title: "File too large", description: `${file.name} exceeds 10MB limit`, variant: "destructive" });
        return;
      }
      const reader = new FileReader();
      reader.onload = (ev) => {
        const dataUrl = ev.target?.result as string;
        setAttachedMedia((prev) => [
          ...prev,
          {
            dataUrl,
            type: file.type.startsWith("video/") ? "video" : "image",
            name: file.name,
            size: file.size,
          },
        ]);
      };
      reader.readAsDataURL(file);
    });

    // Reset input
    if (fileInputRef.current) fileInputRef.current.value = "";
  }, [toast]);

  const handleGenerateImage = async () => {
    if (!input.trim()) return;
    setIsGeneratingImage(true);
    try {
      const r = await fetch("/api/generate/image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: input.trim() }),
      });
      const data = await r.json() as { url?: string; error?: string };
      if (data.url) {
        setGeneratedImages(prev => [{ url: data.url!, prompt: input.trim() }, ...prev]);
        setInput("");
      } else {
        toast({ title: "Image generation failed", description: data.error || "Unknown error", variant: "destructive" });
      }
    } catch {
      toast({ title: "Image generation failed", description: "Could not reach the image service", variant: "destructive" });
    } finally {
      setIsGeneratingImage(false);
    }
  };

  const handleSend = () => {
    if ((!input.trim() && !attachedMedia.length) || !selectedModel) return;

    const imageUrls = attachedMedia.filter((m) => m.type === "image").map((m) => m.dataUrl);
    const videoNames = attachedMedia.filter((m) => m.type === "video").map((m) => m.name);

    const messageText =
      input.trim() +
      (videoNames.length ? `\n\n[Videos attached: ${videoNames.join(", ")}]` : "");

    const doSend = (sessionId?: string) => {
      setInput("");
      setAttachedMedia([]);
      // Show user message instantly — don't wait for server round-trip
      setPendingUserMsg(messageText);
      sendMessage(
        {
          data: {
            message: messageText,
            model: selectedModel,
            sessionId,
            codeContext: effectiveContext,
            images: imageUrls.length ? imageUrls : undefined,
            mode: chatMode !== "normal" ? chatMode : undefined,
          } as Parameters<typeof sendMessage>[0]["data"],
        },
        {
          onSuccess: (response) => {
            setPendingUserMsg(null);
            if (response.sessionId) {
              setActiveChatSessionId(response.sessionId);
              queryClient.invalidateQueries({ queryKey: getGetChatSessionQueryKey(response.sessionId) });
              queryClient.invalidateQueries({ queryKey: getListChatSessionsQueryKey() });
            }
            // Refresh model health after response so statuses update in real-time
            void refetchStatuses();
          },
          onError: () => {
            setPendingUserMsg(null);
            toast({ title: "Error", description: "Failed to send message", variant: "destructive" });
          },
        }
      );
    };

    if (!activeChatSessionId) {
      createSession(
        { data: { title: currentFileName ? `Chat about ${currentFileName}` : "New Chat", model: selectedModel } },
        { onSuccess: (session) => { setActiveChatSessionId(session.id); doSend(session.id); } }
      );
    } else {
      doSend(activeChatSessionId);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleSend(); }
  };

  const copyMessage = (content: string) => {
    navigator.clipboard.writeText(content);
    toast({ title: "Copied", description: "Message copied to clipboard" });
  };

  return (
    <div className="flex h-full w-full">
      {/* Sessions Sidebar */}
      <div className="w-52 border-r border-border bg-card/50 flex-col hidden sm:flex">
        <div className="px-2 py-1.5 border-b border-border flex items-center gap-1">
          <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider flex-1">History</span>
          <Button
            variant="ghost"
            size="icon"
            className="h-6 w-6"
            title="New chat"
            onClick={() => {
              setConfirmClear(false);
              setActiveChatSessionId(null);
              if (selectedModel) {
                createSession(
                  { data: { title: "New Chat", model: selectedModel } },
                  { onSuccess: (s) => { setActiveChatSessionId(s.id); queryClient.invalidateQueries({ queryKey: getListChatSessionsQueryKey() }); } }
                );
              }
            }}
          >
            <Plus className="w-3.5 h-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className={`h-6 w-6 transition-colors ${confirmClear ? "text-destructive bg-destructive/10 hover:bg-destructive/20" : "text-muted-foreground hover:text-destructive"}`}
            title={confirmClear ? "Click again to confirm clear all" : "Clear all history"}
            onClick={handleClearAll}
            onBlur={() => setTimeout(() => setConfirmClear(false), 300)}
          >
            <Trash2 className="w-3.5 h-3.5" />
          </Button>
        </div>

        {confirmClear && (
          <div className="mx-2 mt-1.5 px-2 py-1.5 rounded-md bg-destructive/10 border border-destructive/20 text-[10px] text-destructive text-center leading-snug">
            Click 🗑 again to delete all sessions
          </div>
        )}

        <ScrollArea className="flex-1">
          <div className="p-1.5 flex flex-col gap-0.5">
            {!(sessions as Array<unknown> | undefined)?.length && (
              <p className="text-[10px] text-muted-foreground/50 text-center py-4 px-2">No chats yet</p>
            )}
            {(sessions as Array<{ id: string; title: string; messageCount?: number }> | undefined)?.map((session) => {
              const isActive = activeChatSessionId === session.id;
              const isRenaming = renameSessionId === session.id;
              return (
                <div
                  key={session.id}
                  className={`group flex items-center gap-1.5 px-2 py-1.5 rounded-md cursor-pointer transition-colors ${
                    isActive ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-accent hover:text-foreground"
                  }`}
                  onClick={() => { if (!isRenaming) { setActiveChatSessionId(session.id); setConfirmClear(false); } }}
                >
                  <MessageSquare className="w-3 h-3 shrink-0 opacity-60" />
                  {isRenaming ? (
                    <input
                      ref={renameInputRef}
                      className="flex-1 text-xs bg-background border border-primary/40 rounded px-1 py-0 outline-none min-w-0"
                      value={renameTitle}
                      style={{ fontSize: "16px", transform: "scale(0.75)", transformOrigin: "left center", width: "133%" }}
                      onChange={e => setRenameTitle(e.target.value)}
                      onBlur={() => { void commitRename(session.id, renameTitle); }}
                      onKeyDown={e => {
                        if (e.key === "Enter") { void commitRename(session.id, renameTitle); }
                        if (e.key === "Escape") { setRenameSessionId(null); }
                      }}
                      onClick={e => e.stopPropagation()}
                    />
                  ) : (
                    <span
                      className="flex-1 truncate text-xs font-medium leading-tight"
                      onDoubleClick={(e) => startRename(session.id, session.title, e)}
                      title="Double-click to rename"
                    >{session.title}</span>
                  )}
                  {!isRenaming && session.messageCount != null && session.messageCount > 0 && (
                    <span className="text-[9px] font-mono opacity-40 shrink-0 group-hover:opacity-0 transition-opacity">
                      {session.messageCount}
                    </span>
                  )}
                  {!isRenaming && (
                    <button
                      className="shrink-0 opacity-0 group-hover:opacity-100 transition-opacity hover:text-destructive"
                      title="Delete session"
                      onClick={(e) => { void handleDeleteSession(session.id, e); }}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </ScrollArea>
      </div>

      {/* Chat Area */}
      <div className="flex-1 flex flex-col min-w-0 relative">
        {/* Mobile History Overlay — slide in from left on small screens */}
        {showMobileHistory && (
          <div className="sm:hidden absolute inset-0 z-30 flex flex-col bg-card">
            <div className="flex items-center gap-2 px-3 py-2 border-b border-border">
              <History className="w-4 h-4 text-primary" />
              <span className="text-sm font-semibold flex-1">Chat History</span>
              <button
                className="text-xs px-2 py-1 rounded border border-primary/30 text-primary hover:bg-primary/10 flex items-center gap-1"
                onClick={() => {
                  setActiveChatSessionId(null);
                  setShowMobileHistory(false);
                  if (selectedModel) {
                    createSession(
                      { data: { title: "New Chat", model: selectedModel } },
                      { onSuccess: (s) => { setActiveChatSessionId(s.id); queryClient.invalidateQueries({ queryKey: getListChatSessionsQueryKey() }); } }
                    );
                  }
                }}
              >
                <Plus className="w-3 h-3" /> New Chat
              </button>
              <button onClick={() => setShowMobileHistory(false)} className="p-1 text-muted-foreground hover:text-foreground">
                <X className="w-4 h-4" />
              </button>
            </div>
            <ScrollArea className="flex-1">
              <div className="p-2 flex flex-col gap-1">
                {!(sessions as Array<unknown> | undefined)?.length && (
                  <p className="text-xs text-muted-foreground text-center py-8">No chats yet</p>
                )}
                {(sessions as Array<{ id: string; title: string; messageCount?: number }> | undefined)?.map((s) => {
                  const isMobRenaming = renameSessionId === s.id;
                  return (
                    <div
                      key={s.id}
                      className={`group flex items-center gap-2 px-3 py-2.5 rounded-lg cursor-pointer transition-colors ${activeChatSessionId === s.id ? "bg-primary/10 text-primary" : "hover:bg-accent text-foreground"}`}
                      onClick={() => { if (!isMobRenaming) { setActiveChatSessionId(s.id); setShowMobileHistory(false); } }}
                    >
                      <MessageSquare className="w-4 h-4 shrink-0 opacity-50" />
                      {isMobRenaming ? (
                        <input
                          ref={renameInputRef}
                          className="flex-1 text-sm bg-background border border-primary/40 rounded px-1 outline-none min-w-0"
                          style={{ fontSize: "16px" }}
                          value={renameTitle}
                          onChange={e => setRenameTitle(e.target.value)}
                          onBlur={() => { void commitRename(s.id, renameTitle); }}
                          onKeyDown={e => {
                            if (e.key === "Enter") { void commitRename(s.id, renameTitle); }
                            if (e.key === "Escape") setRenameSessionId(null);
                          }}
                          onClick={e => e.stopPropagation()}
                        />
                      ) : (
                        <span
                          className="flex-1 text-sm truncate"
                          onDoubleClick={(e) => startRename(s.id, s.title, e)}
                          title="Double-click to rename"
                        >{s.title}</span>
                      )}
                      {!isMobRenaming && s.messageCount != null && s.messageCount > 0 && (
                        <span className="text-xs opacity-40 font-mono shrink-0">{s.messageCount}</span>
                      )}
                      {!isMobRenaming && (
                        <button
                          className="p-1 text-muted-foreground hover:text-destructive"
                          onClick={(e) => { void handleDeleteSession(s.id, e); }}
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </ScrollArea>
          </div>
        )}

        {/* Model + context bar */}
        <div className="flex items-center gap-2 px-3 py-1.5 border-b border-border bg-card/30 flex-wrap">
          {/* Mobile-only History button */}
          <button
            className="sm:hidden flex items-center gap-1 h-7 px-2 rounded text-xs text-muted-foreground hover:text-foreground hover:bg-accent transition-colors border border-border/50"
            onClick={() => setShowMobileHistory(true)}
            title="Chat history"
          >
            <History className="w-3.5 h-3.5" />
            <span className="text-[10px]">History</span>
          </button>

          {models && (
            <Select value={selectedModel || ""} onValueChange={setSelectedModel}>
              <SelectTrigger className="h-7 text-xs w-[180px] border-dashed">
                <SelectValue placeholder="Select model" />
              </SelectTrigger>
              <SelectContent className="max-h-[280px]">
                {Object.entries(modelsByProvider).map(([provider, provModels]) => (
                  <SelectGroup key={provider}>
                    <SelectLabel className="text-xs">{provider}</SelectLabel>
                    {provModels.map((m) => {
                      const status = modelStatuses?.[m.id];
                      return (
                        <SelectItem key={m.id} value={m.id} className="text-xs">
                          <span className="flex items-center gap-1.5">
                            {status === "ok" && (
                              <span className="w-1.5 h-1.5 rounded-full bg-green-400 shrink-0" title="Working" />
                            )}
                            {status === "fail" && (
                              <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" title="Unavailable" />
                            )}
                            {!status && (
                              <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground/30 shrink-0" title="Untested" />
                            )}
                            {m.name}
                            {(m as { vision?: boolean }).vision && (
                              <ImageIcon className="w-2.5 h-2.5 text-primary/60" />
                            )}
                          </span>
                        </SelectItem>
                      );
                    })}
                  </SelectGroup>
                ))}
              </SelectContent>
            </Select>
          )}

          {/* Mode selector */}
          <div className="flex items-center gap-0.5">
            {(
              [
                { id: "normal", label: "Normal", icon: null },
                { id: "thinking", label: "Think", icon: <Brain className="w-3 h-3" /> },
                { id: "code", label: "Code", icon: <Code2 className="w-3 h-3" /> },
                { id: "search", label: "Search", icon: <Search className="w-3 h-3" /> },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                onClick={() => setChatMode(m.id)}
                className={`flex items-center gap-1 px-2 py-1 rounded text-xs transition-colors ${
                  chatMode === m.id
                    ? "bg-primary/15 text-primary border border-primary/30"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {m.icon}
                {m.label}
              </button>
            ))}
          </div>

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

        {/* Messages */}
        <div className="flex-1 overflow-y-auto p-4 min-h-0" ref={scrollRef}>
          <div className="flex flex-col gap-4 max-w-3xl mx-auto w-full">
            {(() => {
              const serverMsgs = (currentSession as { messages?: Array<{ id: string; role: string; content: string }> } | undefined)?.messages ?? [];
              const allMsgs = [
                ...serverMsgs,
                ...(pendingUserMsg ? [{ id: "__pending_user__", role: "user", content: pendingUserMsg }] : []),
              ];
              if (allMsgs.length === 0) return (
                <div className="flex flex-col items-center justify-center h-full text-center text-muted-foreground py-10">
                  <Bot className="w-12 h-12 mb-4 opacity-20" />
                  <p className="text-sm">Start a conversation with AI.</p>
                  {aiFileContext && currentFileName && (
                    <p className="text-xs opacity-60 mt-1 flex items-center gap-1">
                      <FileCode className="w-3 h-3" />
                      AI can see <strong>{currentFileName}</strong>
                    </p>
                  )}
                  <p className="text-xs opacity-40 mt-1">Use the 📎 button to attach images</p>
                </div>
              );
              return (
                <>
                  {allMsgs.map((msg) => (
                <div key={msg.id} className={`flex gap-3 group ${msg.role === "user" ? "flex-row-reverse" : ""}`}>
                  <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${msg.role === "user" ? "bg-primary text-primary-foreground" : "bg-muted"}`}>
                    {msg.role === "user" ? <User className="w-4 h-4" /> : <Bot className="w-4 h-4" />}
                  </div>
                  <div className={`rounded-xl px-4 py-2.5 max-w-[85%] text-sm relative ${msg.role === "user" ? "bg-primary text-primary-foreground" : "bg-card border border-border shadow-sm"}`}>
                    <MessageContent content={msg.content} />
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
                  ))}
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
                </>
              );
            })()}
          </div>
        </div>

        {/* Input area */}
        <div className="p-3 bg-card border-t border-border shrink-0">
          {/* Attached media preview */}
          {attachedMedia.length > 0 && (
            <div className="flex flex-wrap gap-2 mb-2">
              {attachedMedia.map((m, i) => (
                <MediaPreview key={i} media={m} onRemove={() => setAttachedMedia((prev) => prev.filter((_, j) => j !== i))} />
              ))}
            </div>
          )}

          {attachFile && aiFileContext && currentFileName && (
            <div className="flex items-center gap-1.5 mb-2 text-xs text-primary/70">
              <FileCode className="w-3 h-3" />
              <span>With context: <strong>{currentFileName}</strong></span>
            </div>
          )}

          {/* Generated images */}
          {generatedImages.length > 0 && (
            <div className="flex flex-wrap gap-2 mb-2">
              {generatedImages.map((img, i) => (
                <div key={i} className="relative group">
                  <img
                    src={img.url}
                    alt={img.prompt}
                    className="h-24 w-24 object-cover rounded-lg border border-border cursor-pointer hover:border-primary/50 transition-colors"
                    onClick={() => window.open(img.url, "_blank")}
                    title={img.prompt}
                  />
                  <button
                    className="absolute top-0.5 right-0.5 bg-black/60 rounded-full p-0.5 opacity-0 group-hover:opacity-100 transition-opacity"
                    onClick={() => setGeneratedImages(prev => prev.filter((_, j) => j !== i))}
                  >
                    <X className="w-2.5 h-2.5 text-white" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="relative max-w-3xl mx-auto">
            <div className="flex items-end gap-2">
              {/* File attach button */}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="shrink-0 mb-1 text-muted-foreground hover:text-foreground transition-colors"
                title="Attach image or video"
              >
                <Paperclip className="w-4 h-4" />
              </button>

              {/* Image generate button */}
              <button
                type="button"
                onClick={handleGenerateImage}
                disabled={isGeneratingImage || !input.trim()}
                className="shrink-0 mb-1 text-muted-foreground hover:text-primary transition-colors disabled:opacity-30"
                title="Generate image from prompt"
              >
                {isGeneratingImage ? (
                  <Wand2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Wand2 className="w-4 h-4" />
                )}
              </button>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,video/*"
                multiple
                className="hidden"
                onChange={handleFileSelect}
              />

              <Textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={
                  attachFile && currentFileName
                    ? `Ask about ${currentFileName}… (🪄 to generate image)`
                    : "Ask anything… (🪄 to generate image, Shift+Enter for newline)"
                }
                className="min-h-[60px] max-h-[200px] resize-none pr-12 text-sm bg-background flex-1"
              />
              <Button
                size="icon"
                className="absolute right-2 bottom-2 h-8 w-8"
                onClick={handleSend}
                disabled={isSending || (!input.trim() && !attachedMedia.length) || !selectedModel}
              >
                <Send className="w-4 h-4" />
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
