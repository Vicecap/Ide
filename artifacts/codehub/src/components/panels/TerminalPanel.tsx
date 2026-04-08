import React, { useEffect, useRef, useState, useCallback } from "react";
import { Terminal } from "xterm";
import { FitAddon } from "@xterm/addon-fit";
import { WebLinksAddon } from "@xterm/addon-web-links";
import "xterm/css/xterm.css";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Server,
  Wifi,
  WifiOff,
  RefreshCw,
  Plus,
  Eye,
  EyeOff,
  Loader2,
  Terminal as TerminalIcon,
  X,
  FolderTree,
  CornerDownLeft,
  AlertCircle,
  CheckCircle2,
  Clipboard,
  Bot,
  Send,
  Trash2,
  RotateCcw,
  Cpu,
  HardDrive,
  Save,
  ChevronDown,
  Play,
  Zap,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useWorkspaceStore, VpsProfile } from "@/store/workspace";
import { VpsMonitor } from "@/components/panels/VpsMonitor";
import { AiAutoPanel } from "@/components/panels/AiAutoPanel";

const MSG = {
  DATA: "data",
  RESIZE: "resize",
  SSH_CONNECT: "ssh_connect",
  SSH_DISCONNECT: "ssh_disconnect",
  STATUS: "status",
  ERROR: "error",
  VPS_FILES: "vps_files",
  VPS_FILE_CONTENT: "vps_file_content",
  VPS_WRITE_DONE: "vps_write_done",
  VPS_STATS: "vps_stats",
} as const;

function buildWsUrl(): string {
  const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${proto}//${window.location.host}/api/terminal`;
}

function newProfileId() {
  return `vps_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export function TerminalPanel() {
  const {
    setVpsConnected, setVpsFiles, setVpsFileContent,
    setVpsSendMessage, setSidebarTab, setSidebarOpen, setActiveTab,
    vpsProfiles, lastVpsConfig,
    saveVpsProfile, deleteVpsProfile, setLastVpsConfig,
    vpsStats, setVpsStats,
    setVpsAdvancedStats, setVpsActionResult,
    selectedModel, setUserVpsCount,
  } = useWorkspaceStore();

  const [termSubTab, setTermSubTab] = useState<"terminal" | "monitor" | "auto">("terminal");

  const termRef = useRef<HTMLDivElement>(null);
  const xtermRef = useRef<Terminal | null>(null);
  const fitAddonRef = useRef<FitAddon | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const statsIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const [connected, setConnected] = useState(false);
  const [sshLabel, setSshLabel] = useState<string | null>(null);
  const [showSshDialog, setShowSshDialog] = useState(false);
  const [showPass, setShowPass] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);
  const [connectOk, setConnectOk] = useState(false);

  // AI assistant state
  const [showAi, setShowAi] = useState(false);
  const [aiInput, setAiInput] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiResult, setAiResult] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);

  const connectingVpsRef = useRef(false);
  const pendingLabelRef = useRef("");
  const pendingHostRef = useRef("");
  const pendingConfigRef = useRef<Omit<VpsProfile, 'id' | 'name'> | null>(null);

  const emptyForm = { host: "", port: "22", username: "root", password: "", privateKey: "" };
  const [form, setForm] = useState(emptyForm);
  const [profileName, setProfileName] = useState("");
  const [mobileInput, setMobileInput] = useState("");
  const mobileInputRef = useRef<HTMLInputElement>(null);

  const outputBufferRef = useRef<string>("");
  const [showCopyModal, setShowCopyModal] = useState(false);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copyTextareaRef = useRef<HTMLTextAreaElement>(null);

  const appendToBuffer = useCallback((raw: string) => {
    const stripped = raw.replace(/\x1b\[[0-9;?]*[a-zA-Z]/g, "").replace(/\r/g, "");
    outputBufferRef.current = (outputBufferRef.current + stripped).slice(-8000);
  }, []);

  const sendMsg = useCallback((obj: object) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(obj));
    }
  }, []);

  const sendToTerminal = useCallback((data: string) => {
    sendMsg({ type: MSG.DATA, data });
  }, [sendMsg]);

  const handleMobileSubmit = useCallback(() => {
    if (!mobileInput) {
      sendToTerminal("\r");
    } else {
      sendToTerminal(mobileInput + "\r");
      setMobileInput("");
    }
    mobileInputRef.current?.focus();
  }, [mobileInput, sendToTerminal]);

  const focusTerminal = useCallback(() => {
    const ta = termRef.current?.querySelector(".xterm-helper-textarea") as HTMLTextAreaElement | null;
    if (ta) ta.focus({ preventScroll: true });
    else xtermRef.current?.focus();
  }, []);

  const stopStats = useCallback(() => {
    if (statsIntervalRef.current) {
      clearInterval(statsIntervalRef.current);
      statsIntervalRef.current = null;
    }
    setVpsStats(null);
  }, [setVpsStats]);

  const startStats = useCallback((ws: WebSocket) => {
    stopStats();
    const poll = () => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: MSG.VPS_STATS }));
      }
    };
    poll();
    statsIntervalRef.current = setInterval(poll, 30_000);
  }, [stopStats]);

  const initTerminal = useCallback(() => {
    if (!termRef.current || xtermRef.current) return;
    const term = new Terminal({
      theme: {
        background: "#0d1117", foreground: "#e6edf3", cursor: "#7c3aed",
        cursorAccent: "#0d1117", selectionBackground: "#7c3aed44",
        black: "#484f58", red: "#ff7b72", green: "#3fb950", yellow: "#d29922",
        blue: "#58a6ff", magenta: "#bc8cff", cyan: "#39d353", white: "#b1bac4",
        brightBlack: "#6e7681", brightRed: "#ffa198", brightGreen: "#56d364",
        brightYellow: "#e3b341", brightBlue: "#79c0ff", brightMagenta: "#d2a8ff",
        brightCyan: "#56d364", brightWhite: "#f0f6fc",
      },
      fontFamily: '"Fira Code", "JetBrains Mono", monospace',
      fontSize: 13, lineHeight: 1.4, cursorBlink: true, cursorStyle: "bar",
      scrollback: 5000, allowTransparency: true,
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.loadAddon(new WebLinksAddon());
    term.open(termRef.current);
    fit.fit();
    xtermRef.current = term;
    fitAddonRef.current = fit;
    const helperTa = termRef.current.querySelector(".xterm-helper-textarea") as HTMLTextAreaElement | null;
    if (helperTa) {
      helperTa.setAttribute("autocomplete", "off");
      helperTa.setAttribute("autocorrect", "off");
      helperTa.setAttribute("autocapitalize", "none");
      helperTa.setAttribute("spellcheck", "false");
    }
    term.onData((data) => sendMsg({ type: MSG.DATA, data }));
    term.onResize(({ cols, rows }) => sendMsg({ type: MSG.RESIZE, cols, rows }));
  }, [sendMsg]);

  const connect = useCallback(() => {
    if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
    const ws = new WebSocket(buildWsUrl());
    wsRef.current = ws;
    setVpsSendMessage((msg) => {
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
    });

    ws.onopen = () => {
      setConnected(true);
      if (fitAddonRef.current && xtermRef.current) {
        fitAddonRef.current.fit();
        const { cols, rows } = xtermRef.current;
        ws.send(JSON.stringify({ type: MSG.RESIZE, cols, rows }));
      }
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data) as {
          type: string; data?: string; files?: unknown[];
          path?: string; content?: string;
          cpu?: number; ramUsed?: number; ramTotal?: number;
        };

        if (msg.type === MSG.DATA || msg.type === MSG.STATUS) {
          const chunk = msg.data ?? "";
          xtermRef.current?.write(chunk);
          appendToBuffer(chunk);
          if (connectingVpsRef.current && (msg.data ?? "").includes("SSH connected")) {
            connectingVpsRef.current = false;
            setSshLabel(pendingLabelRef.current);
            setVpsConnected(true, pendingHostRef.current);
            if (pendingConfigRef.current) setLastVpsConfig(pendingConfigRef.current);
            setConnecting(false);
            setConnectOk(true);
            startStats(ws);
            // Auto-load VPS filesystem and switch sidebar to VPS view
            setTimeout(() => {
              ws.send(JSON.stringify({ type: "vps_list_files", path: "/" }));
              setSidebarTab("vps");
              setSidebarOpen(true);
              // Refresh VPS count in profile
              const base = (import.meta.env.BASE_URL ?? "").replace(/\/$/, "");
              fetch(`${base}/api/vps/connections`)
                .then(r => r.ok ? r.json() : [])
                .then(list => { if (Array.isArray(list)) setUserVpsCount(list.length); })
                .catch(() => {});
            }, 600);
            setTimeout(() => {
              setShowSshDialog(false);
              setConnectOk(false);
            }, 800);
          }
        }
        if (msg.type === "error") {
          const errText = (msg.data ?? "Error").replace(/\x1b\[[0-9;]*m/g, "");
          xtermRef.current?.write(`\x1b[31m${msg.data ?? "Error"}\x1b[0m\r\n`);
          if (connectingVpsRef.current) {
            connectingVpsRef.current = false;
            setConnecting(false);
            setConnectError(errText.trim());
          }
        }
        if (msg.type === MSG.VPS_STATS && msg.cpu !== undefined) {
          setVpsStats({ cpu: msg.cpu, ramUsed: msg.ramUsed ?? 0, ramTotal: msg.ramTotal ?? 0 });
        }
        if (msg.type === "vps_advanced_stats") {
          const m = msg as Record<string, unknown>;
          if (!m.error) {
            setVpsAdvancedStats({
              cpu: (m.cpu as number) ?? 0,
              ramUsed: (m.ramUsed as number) ?? 0,
              ramTotal: (m.ramTotal as number) ?? 0,
              diskUsed: (m.diskUsed as string) ?? "0",
              diskTotal: (m.diskTotal as string) ?? "0",
              diskPercent: (m.diskPercent as number) ?? 0,
              pm2: (m.pm2 as import("@/store/workspace").Pm2Process[]) ?? [],
              docker: (m.docker as import("@/store/workspace").DockerContainer[]) ?? [],
              crashes: (m.crashes as import("@/store/workspace").CrashEntry[]) ?? [],
              fetchedAt: Date.now(),
            });
          }
        }
        if (msg.type === "vps_action_result") {
          const m = msg as Record<string, unknown>;
          setVpsActionResult({
            action: (m.action as string) ?? "",
            target: (m.target as string) ?? "",
            success: (m.success as boolean) ?? false,
            output: (m.output as string) ?? "",
          });
        }
        if (msg.type === "vps_files" && Array.isArray(msg.files)) {
          setVpsFiles(msg.files as import("@/store/workspace").VpsFile[]);
        }
        if (msg.type === "vps_file_content" && msg.path) {
          setVpsFileContent(msg.path, msg.content ?? "");
        }
      } catch {
        xtermRef.current?.write(event.data);
      }
    };

    ws.onclose = () => {
      setConnected(false);
      setSshLabel(null);
      setVpsConnected(false, null);
      setVpsFiles([]);
      setVpsSendMessage(null);
      stopStats();
      xtermRef.current?.write("\r\n\x1b[33mDisconnected. Reconnecting…\x1b[0m\r\n");
      reconnectTimer.current = setTimeout(connect, 3000);
    };

    ws.onerror = () => setConnected(false);
  }, [setVpsConnected, setVpsFiles, setVpsFileContent, setVpsSendMessage,
      appendToBuffer, startStats, stopStats, setLastVpsConfig, setVpsStats,
      setVpsAdvancedStats, setVpsActionResult]);

  useEffect(() => {
    initTerminal();
    connect();
    const onResize = () => fitAddonRef.current?.fit();
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
      if (statsIntervalRef.current) clearInterval(statsIntervalRef.current);
      wsRef.current?.close();
      xtermRef.current?.dispose();
      xtermRef.current = null;
    };
  }, [initTerminal, connect]);

  const handleSshConnect = (overrideForm?: typeof form) => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    const f = overrideForm ?? form;
    const label = `${f.username}@${f.host}`;
    connectingVpsRef.current = true;
    pendingLabelRef.current = label;
    pendingHostRef.current = f.host;
    pendingConfigRef.current = { host: f.host, port: f.port, username: f.username, password: f.password, privateKey: f.privateKey };
    setConnecting(true);
    setConnectError(null);
    setConnectOk(false);
    wsRef.current.send(JSON.stringify({
      type: MSG.SSH_CONNECT,
      host: f.host, port: Number(f.port) || 22,
      username: f.username,
      password: f.password || undefined,
      privateKey: f.privateKey || undefined,
    }));
  };

  const handleSshDisconnect = () => {
    sendMsg({ type: MSG.SSH_DISCONNECT });
    setSshLabel(null);
    setVpsConnected(false, null);
    setVpsFiles([]);
    stopStats();
  };

  const handleReconnect = () => {
    wsRef.current?.close();
    if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
    setTimeout(connect, 100);
  };

  const handleOneClickReconnect = () => {
    if (!lastVpsConfig || !connected) return;
    const f = { ...lastVpsConfig };
    handleSshConnect(f);
  };

  const handleShowVpsFiles = () => {
    setSidebarTab("vps");
    setActiveTab("file");
  };

  const handleSaveProfile = () => {
    if (!form.host) return;
    const name = profileName.trim() || `${form.username}@${form.host}`;
    saveVpsProfile({
      id: newProfileId(),
      name,
      host: form.host,
      port: form.port,
      username: form.username,
      password: form.password,
      privateKey: form.privateKey,
    });
    setProfileName("");
  };

  const loadProfile = (p: VpsProfile) => {
    setForm({ host: p.host, port: p.port, username: p.username, password: p.password, privateKey: p.privateKey });
  };

  // AI Terminal Assistant
  const handleAiSubmit = async () => {
    if (!aiInput.trim() || aiLoading) return;
    setAiLoading(true);
    setAiResult(null);
    setAiError(null);
    try {
      const model = selectedModel || "openai/gpt-4o-mini";
      const sshContext = sshLabel ? `The user is currently connected to a VPS via SSH (${sshLabel}).` : "The user is in a local bash shell.";
      const res = await fetch("/api/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model,
          messages: [
            {
              role: "system",
              content: `You are a Linux terminal assistant. ${sshContext} When the user describes what they want to do, respond with ONLY the exact bash command(s) they should run. No explanation, no markdown fences, no commentary — just the raw command. If multiple commands are needed, separate them with && or put them on separate lines.`,
            },
            { role: "user", content: aiInput.trim() },
          ],
        }),
      });
      if (!res.ok) throw new Error(`API error ${res.status}`);
      const data = await res.json();
      const cmd = data.choices?.[0]?.message?.content?.trim() ?? "";
      if (!cmd) throw new Error("Empty response from AI");
      setAiResult(cmd);
    } catch (e) {
      setAiError(e instanceof Error ? e.message : "AI request failed");
    } finally {
      setAiLoading(false);
    }
  };

  const ramPct = vpsStats && vpsStats.ramTotal > 0
    ? Math.round((vpsStats.ramUsed / vpsStats.ramTotal) * 100)
    : 0;

  return (
    <div className="flex flex-col h-full min-h-0 bg-[#0d1117] relative">
      {/* ── Toolbar ── */}
      <div className="flex items-center gap-1.5 px-3 py-1.5 border-b border-white/10 bg-[#161b22] shrink-0 overflow-x-auto hide-scrollbar">
        <TerminalIcon className="w-3.5 h-3.5 text-[#7c3aed] shrink-0" />
        {/* Sub-tab switcher — Terminal / Monitor / Auto */}
        <div className="flex items-center bg-white/5 border border-white/10 rounded-md shrink-0">
          {(["terminal", "monitor", "auto"] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => setTermSubTab(tab)}
              className={cn(
                "px-2 py-0.5 rounded-md text-[11px] font-medium transition-colors capitalize",
                termSubTab === tab ? "bg-[#7c3aed] text-white" : "text-white/50 hover:text-white/80"
              )}
            >{tab === "auto" ? "⚡ Auto" : tab.charAt(0).toUpperCase() + tab.slice(1)}</button>
          ))}
        </div>
        <span className="mr-auto" />

        {/* Server stats pill */}
        {vpsStats && (
          <div className="flex items-center gap-2 bg-white/5 border border-white/10 rounded px-2 py-0.5 shrink-0">
            <div className="flex items-center gap-1 text-[10px]">
              <Cpu className="w-2.5 h-2.5 text-blue-400" />
              <span className={vpsStats.cpu > 80 ? "text-red-400" : vpsStats.cpu > 50 ? "text-yellow-400" : "text-green-400"}>
                {vpsStats.cpu}%
              </span>
            </div>
            <div className="flex items-center gap-1 text-[10px]">
              <HardDrive className="w-2.5 h-2.5 text-purple-400" />
              <span className={ramPct > 80 ? "text-red-400" : ramPct > 60 ? "text-yellow-400" : "text-green-400"}>
                {vpsStats.ramUsed}M/{vpsStats.ramTotal}M
              </span>
            </div>
          </div>
        )}

        {sshLabel ? (
          <>
            <div className="flex items-center gap-1.5 bg-emerald-500/10 border border-emerald-500/30 rounded px-2 py-0.5 shrink-0">
              <Server className="w-3 h-3 text-emerald-400" />
              <span className="text-xs text-emerald-300 font-mono">{sshLabel}</span>
              <button onClick={handleSshDisconnect} className="ml-0.5 text-white/40 hover:text-white/80">
                <X className="w-3 h-3" />
              </button>
            </div>
            <button title="Browse VPS files" onClick={handleShowVpsFiles} className="text-white/50 hover:text-white/90 transition-colors shrink-0">
              <FolderTree className="w-3.5 h-3.5" />
            </button>
          </>
        ) : (
          <>
            {/* One-click reconnect */}
            {lastVpsConfig && connected && (
              <button
                title={`Reconnect to ${lastVpsConfig.username}@${lastVpsConfig.host}`}
                onClick={handleOneClickReconnect}
                disabled={connecting}
                className="flex items-center gap-1 px-2 py-0.5 rounded text-xs text-cyan-300 bg-cyan-500/10 border border-cyan-500/30 hover:bg-cyan-500/20 transition-colors shrink-0 disabled:opacity-50"
              >
                {connecting ? <Loader2 className="w-3 h-3 animate-spin" /> : <RotateCcw className="w-3 h-3" />}
                <span className="font-mono text-[10px]">{lastVpsConfig.username}@{lastVpsConfig.host}</span>
              </button>
            )}
            <Button
              size="sm" variant="outline"
              className="h-6 text-xs gap-1 px-2 border-white/10 bg-white/5 text-white/70 hover:bg-white/10 hover:text-white shrink-0"
              onClick={() => setShowSshDialog(true)} disabled={!connected}
            >
              <Plus className="w-3 h-3" /> SSH
            </Button>
          </>
        )}

        <div className={cn("flex items-center gap-1 text-xs shrink-0", connected ? "text-emerald-400" : "text-red-400")}>
          {connected ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
        </div>

        {/* AI assistant toggle */}
        <button
          onClick={() => setShowAi(v => !v)}
          className={cn(
            "text-white/40 hover:text-white/80 transition-colors shrink-0",
            showAi && "text-purple-400 hover:text-purple-300"
          )}
          title="AI terminal assistant"
        >
          <Bot className="w-3.5 h-3.5" />
        </button>

        <button
          onClick={() => {
            const sel = xtermRef.current?.getSelection();
            if (sel) navigator.clipboard.writeText(sel).catch(() => {});
          }}
          className="text-white/40 hover:text-white/80 transition-colors shrink-0"
          title="Copy selected text"
        >
          <Clipboard className="w-3.5 h-3.5" />
        </button>
        <button onClick={handleReconnect} className="text-white/40 hover:text-white/80 transition-colors shrink-0" title="Reconnect WebSocket">
          <RefreshCw className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* ── AI Terminal Assistant panel ── */}
      {showAi && (
        <div className="border-b border-white/10 bg-[#161b22] shrink-0 p-2 space-y-2">
          <div className="flex items-center gap-2">
            <Bot className="w-3.5 h-3.5 text-purple-400 shrink-0" />
            <span className="text-[11px] text-purple-300 font-medium">AI Terminal Assistant</span>
          </div>
          <div className="flex gap-1.5">
            <input
              type="text"
              className="flex-1 h-8 rounded bg-white/5 border border-white/10 px-2.5 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-purple-500/50"
              placeholder="Describe what you want to do…"
              value={aiInput}
              onChange={e => setAiInput(e.target.value)}
              onKeyDown={e => { if (e.key === "Enter") handleAiSubmit(); }}
              style={{ fontSize: "16px" }}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="none"
            />
            <button
              onClick={handleAiSubmit}
              disabled={aiLoading || !aiInput.trim()}
              className="h-8 px-2.5 rounded bg-purple-600 hover:bg-purple-500 disabled:opacity-40 flex items-center justify-center transition-colors"
            >
              {aiLoading ? <Loader2 className="w-3.5 h-3.5 text-white animate-spin" /> : <Send className="w-3.5 h-3.5 text-white" />}
            </button>
          </div>

          {aiError && (
            <div className="flex items-center gap-1.5 text-[11px] text-red-400 bg-red-500/10 border border-red-500/20 rounded px-2 py-1.5">
              <AlertCircle className="w-3 h-3 shrink-0" />
              {aiError}
            </div>
          )}

          {aiResult && (
            <div className="bg-[#0d1117] border border-white/10 rounded p-2 space-y-1.5">
              <pre className="text-xs text-green-300 font-mono whitespace-pre-wrap break-all leading-relaxed">{aiResult}</pre>
              <div className="flex gap-1.5">
                <button
                  className="flex items-center gap-1 px-2.5 py-1 rounded text-[11px] bg-blue-500/10 border border-blue-500/30 text-blue-300 hover:bg-blue-500/20 transition-colors"
                  onClick={() => { setMobileInput(aiResult); setAiResult(null); setAiInput(""); }}
                >
                  <ChevronDown className="w-3 h-3" /> Insert
                </button>
                <button
                  className="flex items-center gap-1 px-2.5 py-1 rounded text-[11px] bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/20 transition-colors"
                  onClick={() => {
                    sendToTerminal(aiResult + "\r");
                    setAiResult(null);
                    setAiInput("");
                  }}
                >
                  <Play className="w-3 h-3" /> Run
                </button>
                <button
                  className="ml-auto flex items-center gap-1 px-2 py-1 rounded text-[11px] text-white/30 hover:text-white/60 transition-colors"
                  onClick={() => setAiResult(null)}
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── VPS Monitor ── */}
      {termSubTab === "monitor" && (
        <VpsMonitor sendMsg={sendMsg} />
      )}

      {/* ── AI Auto Panel ── */}
      {termSubTab === "auto" && (
        <AiAutoPanel sendMsg={sendMsg} />
      )}

      {/* ── xterm ── */}
      <div
        className={cn("flex-1 min-h-0 p-1 overflow-hidden", (termSubTab === "monitor" || termSubTab === "auto") && "hidden")}
        ref={termRef}
        onClick={focusTerminal}
        onTouchStart={() => {
          longPressTimerRef.current = setTimeout(() => {
            setShowCopyModal(true);
            setTimeout(() => { copyTextareaRef.current?.select(); }, 80);
          }, 500);
        }}
        onTouchMove={() => {
          if (longPressTimerRef.current) { clearTimeout(longPressTimerRef.current); longPressTimerRef.current = null; }
        }}
        onTouchEnd={() => {
          if (longPressTimerRef.current) { clearTimeout(longPressTimerRef.current); longPressTimerRef.current = null; }
        }}
      />

      {/* ── Copy modal ── */}
      {showCopyModal && (
        <div className="absolute inset-0 z-50 flex flex-col bg-black/90 p-3 gap-2">
          <div className="flex items-center justify-between shrink-0">
            <span className="text-xs text-white/70 font-semibold">Select &amp; Copy Output</span>
            <button
              className="text-white/50 hover:text-white px-3 py-1 rounded border border-white/20 text-xs"
              onClick={async () => {
                const text = copyTextareaRef.current?.value ?? outputBufferRef.current;
                await navigator.clipboard.writeText(text).catch(() => {});
                setShowCopyModal(false);
              }}
            >Copy All</button>
            <button className="text-white/50 hover:text-white text-xs px-2" onClick={() => setShowCopyModal(false)}>✕ Close</button>
          </div>
          <textarea
            ref={copyTextareaRef}
            className="flex-1 bg-[#0d1117] text-[#e6edf3] font-mono text-xs rounded border border-white/10 p-2 resize-none focus:outline-none"
            readOnly
            value={outputBufferRef.current}
          />
          <p className="text-[10px] text-white/30 text-center shrink-0">Long-press to select text. Tap "Copy All" to copy everything.</p>
        </div>
      )}

      {/* ── Mobile keyboard bar ── */}
      <div className={cn("shrink-0 border-t border-white/10 bg-[#161b22]", (termSubTab === "monitor" || termSubTab === "auto") && "hidden")}>
        <div className="flex items-center gap-1 px-2 py-1 overflow-x-auto hide-scrollbar">
          {sshLabel ? (
            <button
              className="shrink-0 flex items-center gap-1 px-2.5 py-1 rounded text-[11px] text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 active:bg-emerald-500/20 transition-colors"
              onMouseDown={(e) => { e.preventDefault(); handleSshDisconnect(); }}
              onTouchStart={(e) => { e.preventDefault(); handleSshDisconnect(); }}
            >
              <Server className="w-3 h-3" />{sshLabel}
            </button>
          ) : (
            <button
              className="shrink-0 flex items-center gap-1 px-2.5 py-1 rounded text-[11px] text-purple-300 bg-purple-500/10 border border-purple-500/30 active:bg-purple-500/20 transition-colors"
              onMouseDown={(e) => { e.preventDefault(); if (connected) setShowSshDialog(true); }}
              onTouchStart={(e) => { e.preventDefault(); if (connected) setShowSshDialog(true); }}
            >
              <Plus className="w-3 h-3" />SSH
            </button>
          )}
          <div className="w-px h-4 bg-white/10 shrink-0 mx-0.5" />
          {[
            { label: "Tab", data: "\t" },
            { label: "Ctrl+C", data: "\x03" },
            { label: "Ctrl+D", data: "\x04" },
            { label: "Esc", data: "\x1b" },
            { label: "↑", data: "\x1b[A" },
            { label: "↓", data: "\x1b[B" },
            { label: "←", data: "\x1b[D" },
            { label: "→", data: "\x1b[C" },
            { label: "Home", data: "\x1b[H" },
            { label: "End", data: "\x1b[F" },
          ].map(({ label, data }) => (
            <button
              key={label}
              className="shrink-0 px-2.5 py-1 rounded text-[11px] font-mono text-white/70 bg-white/5 hover:bg-white/10 active:bg-white/15 border border-white/10 transition-colors"
              onMouseDown={(e) => { e.preventDefault(); sendToTerminal(data); }}
              onTouchStart={(e) => { e.preventDefault(); sendToTerminal(data); }}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5 px-2 pb-2">
          <input
            ref={mobileInputRef}
            type="text"
            className="flex-1 h-9 rounded-lg bg-white/5 border border-white/10 px-3 text-sm text-white font-mono placeholder:text-white/30 focus:outline-none focus:border-purple-500/50"
            placeholder="Type command…"
            value={mobileInput}
            onChange={e => setMobileInput(e.target.value)}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            style={{ fontSize: "16px" }}
            onKeyDown={e => {
              if (e.key === "Enter") { e.preventDefault(); handleMobileSubmit(); }
            }}
          />
          <button
            className="h-9 w-9 rounded-lg bg-purple-600 hover:bg-purple-500 active:bg-purple-700 flex items-center justify-center shrink-0 transition-colors"
            onMouseDown={(e) => { e.preventDefault(); handleMobileSubmit(); }}
            onTouchStart={(e) => { e.preventDefault(); handleMobileSubmit(); }}
          >
            <CornerDownLeft className="w-4 h-4 text-white" />
          </button>
        </div>
      </div>

      {/* ── SSH Dialog ── */}
      <Dialog open={showSshDialog} onOpenChange={(open) => {
        if (!open) {
          connectingVpsRef.current = false;
          setConnecting(false);
          setConnectError(null);
          setConnectOk(false);
        }
        setShowSshDialog(open);
      }}>
        <DialogContent className="w-[calc(100vw-2rem)] max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Server className="w-4 h-4 text-primary" />
              Connect to VPS via SSH
            </DialogTitle>
            <DialogDescription>
              Files appear in the VPS tab once connected. AI can read any file you open.
            </DialogDescription>
          </DialogHeader>

          {/* Saved profiles */}
          {vpsProfiles.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Saved Profiles</p>
              <div className="flex flex-col gap-1.5">
                {vpsProfiles.map((p) => (
                  <div key={p.id} className="flex items-center gap-2 bg-muted/50 border border-border rounded-lg px-3 py-2">
                    <Server className="w-3.5 h-3.5 text-primary shrink-0" />
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium truncate">{p.name}</div>
                      <div className="text-xs text-muted-foreground font-mono truncate">{p.username}@{p.host}:{p.port}</div>
                    </div>
                    <button
                      className="text-xs px-2.5 py-1 rounded bg-primary/10 text-primary border border-primary/20 hover:bg-primary/20 transition-colors shrink-0"
                      onClick={() => loadProfile(p)}
                    >
                      Load
                    </button>
                    <button
                      className="text-xs px-2 py-1 rounded hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors shrink-0"
                      onClick={() => deleteVpsProfile(p.id)}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
              <hr className="border-border" />
            </div>
          )}

          <div className="space-y-4 py-1">
            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-2 space-y-1.5">
                <Label className="text-sm font-medium">Host / IP</Label>
                <Input placeholder="192.168.1.1" value={form.host} onChange={(e) => setForm((p) => ({ ...p, host: e.target.value }))} className="h-10 font-mono" style={{ fontSize: "16px" }} disabled={connecting} />
              </div>
              <div className="space-y-1.5">
                <Label className="text-sm font-medium">Port</Label>
                <Input placeholder="22" value={form.port} onChange={(e) => setForm((p) => ({ ...p, port: e.target.value }))} className="h-10 font-mono" style={{ fontSize: "16px" }} disabled={connecting} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label className="text-sm font-medium">Username</Label>
              <Input placeholder="root" value={form.username} onChange={(e) => setForm((p) => ({ ...p, username: e.target.value }))} className="h-10 font-mono" style={{ fontSize: "16px" }} disabled={connecting} />
            </div>
            <div className="space-y-1.5">
              <Label className="text-sm font-medium">Password</Label>
              <div className="relative">
                <Input type={showPass ? "text" : "password"} placeholder="Leave empty to use SSH key" value={form.password} onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))} className="h-10 pr-10 font-mono" style={{ fontSize: "16px" }} disabled={connecting} />
                <button type="button" onClick={() => setShowPass((v) => !v)} className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-muted-foreground hover:text-foreground">
                  {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label className="text-sm font-medium">Private Key (paste PEM)</Label>
              <textarea
                className="w-full h-20 rounded-md border border-input bg-background px-3 py-2 font-mono resize-none focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-50"
                style={{ fontSize: "16px" }}
                placeholder={"-----BEGIN RSA PRIVATE KEY-----\n..."}
                value={form.privateKey}
                onChange={(e) => setForm((p) => ({ ...p, privateKey: e.target.value }))}
                disabled={connecting}
              />
            </div>

            {/* Save profile row */}
            <div className="flex gap-2">
              <Input
                placeholder="Profile name (optional)"
                value={profileName}
                onChange={e => setProfileName(e.target.value)}
                className="h-9 text-sm flex-1"
                style={{ fontSize: "16px" }}
                disabled={connecting}
              />
              <Button
                variant="outline"
                size="sm"
                className="h-9 gap-1.5 shrink-0"
                onClick={handleSaveProfile}
                disabled={!form.host || connecting}
              >
                <Save className="w-3.5 h-3.5" /> Save
              </Button>
            </div>

            {connecting && !connectError && !connectOk && (
              <div className="flex items-center gap-2 rounded-md bg-primary/10 border border-primary/20 px-3 py-2 text-xs text-primary">
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                Connecting to {form.host}… (timeout 25 s)
              </div>
            )}
            {connectOk && (
              <div className="flex items-center gap-2 rounded-md bg-emerald-500/10 border border-emerald-500/20 px-3 py-2 text-xs text-emerald-400">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                Connected! Opening session…
              </div>
            )}
            {connectError && (
              <div className="rounded-md bg-destructive/10 border border-destructive/20 px-3 py-2 text-xs text-destructive space-y-1">
                <div className="flex items-center gap-2 font-medium">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  Connection failed
                </div>
                <p className="font-mono pl-5 break-all">{connectError}</p>
              </div>
            )}
          </div>

          <DialogFooter className="gap-2">
            <Button
              variant="ghost"
              className="text-sm"
              onClick={() => setShowSshDialog(false)}
              disabled={connecting}
            >
              Cancel
            </Button>
            <Button
              className="gap-2 text-sm"
              onClick={() => handleSshConnect()}
              disabled={!form.host || connecting}
            >
              {connecting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Zap className="w-4 h-4" />}
              {connecting ? "Connecting…" : "Connect"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
