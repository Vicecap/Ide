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
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useWorkspaceStore } from "@/store/workspace";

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
} as const;

function buildWsUrl(): string {
  const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${proto}//${window.location.host}/api/terminal`;
}

export function TerminalPanel() {
  const {
    setVpsConnected, setVpsFiles, setVpsFileContent,
    setVpsSendMessage, setSidebarTab, setActiveTab,
  } = useWorkspaceStore();

  const termRef = useRef<HTMLDivElement>(null);
  const xtermRef = useRef<Terminal | null>(null);
  const fitAddonRef = useRef<FitAddon | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [connected, setConnected] = useState(false);
  const [sshLabel, setSshLabel] = useState<string | null>(null);
  const [showSshDialog, setShowSshDialog] = useState(false);
  const [showPass, setShowPass] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);
  const [connectOk, setConnectOk] = useState(false);

  // Refs for detecting SSH success/error inside ws.onmessage closures (avoid stale state)
  const connectingVpsRef = useRef(false);
  const pendingLabelRef = useRef("");
  const pendingHostRef = useRef("");

  const [form, setForm] = useState({
    host: "", port: "22", username: "root", password: "", privateKey: "",
  });
  const [mobileInput, setMobileInput] = useState("");
  const mobileInputRef = useRef<HTMLInputElement>(null);

  // Rolling plain-text output buffer for copy-on-mobile (strips ANSI escapes)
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

  // Always send directly via WebSocket — xterm.input() only echoes locally,
  // the shell/SSH never sees it. The PTY/SSH stream echoes it back to xterm.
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

  // Focus the xterm helper textarea directly (needed for mobile keyboard)
  const focusTerminal = useCallback(() => {
    const ta = termRef.current?.querySelector(".xterm-helper-textarea") as HTMLTextAreaElement | null;
    if (ta) {
      ta.focus({ preventScroll: true });
    } else {
      xtermRef.current?.focus();
    }
  }, []);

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

    // Make xterm's hidden textarea usable on mobile by removing its off-screen position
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

    // Register send function in store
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
          type: string; data?: string; files?: unknown[]; path?: string; content?: string;
        };

        if (msg.type === MSG.DATA || msg.type === MSG.STATUS) {
          const chunk = msg.data ?? "";
          xtermRef.current?.write(chunk);
          appendToBuffer(chunk);
          // Detect SSH connection success (server sends "✓ SSH connected" in STATUS)
          if (connectingVpsRef.current && (msg.data ?? "").includes("SSH connected")) {
            connectingVpsRef.current = false;
            setSshLabel(pendingLabelRef.current);
            setVpsConnected(true, pendingHostRef.current);
            setConnecting(false);
            setConnectOk(true);
            // Auto-close dialog after a brief moment so user sees the success tick
            setTimeout(() => {
              setShowSshDialog(false);
              setConnectOk(false);
            }, 800);
          }
        }
        if (msg.type === MSG.ERROR) {
          const errText = (msg.data ?? "Error").replace(/\x1b\[[0-9;]*m/g, "");
          xtermRef.current?.write(`\x1b[31m${msg.data ?? "Error"}\x1b[0m\r\n`);
          // Surface error inside the SSH dialog if we were still connecting
          if (connectingVpsRef.current) {
            connectingVpsRef.current = false;
            setConnecting(false);
            setConnectError(errText.trim());
          }
        }
        // VPS files list received — update sidebar
        if (msg.type === MSG.VPS_FILES && Array.isArray(msg.files)) {
          setVpsFiles(msg.files as import("@/store/workspace").VpsFile[]);
        }
        // VPS file content received
        if (msg.type === MSG.VPS_FILE_CONTENT && msg.path) {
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
      xtermRef.current?.write("\r\n\x1b[33mDisconnected. Reconnecting…\x1b[0m\r\n");
      reconnectTimer.current = setTimeout(connect, 3000);
    };

    ws.onerror = () => setConnected(false);
  }, [setVpsConnected, setVpsFiles, setVpsFileContent, setVpsSendMessage, appendToBuffer]);

  useEffect(() => {
    initTerminal();
    connect();
    const onResize = () => fitAddonRef.current?.fit();
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
      wsRef.current?.close();
      xtermRef.current?.dispose();
      xtermRef.current = null;
    };
  }, [initTerminal, connect]);

  const handleSshConnect = () => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    const label = `${form.username}@${form.host}`;
    // Store pending info in refs (accessible inside ws.onmessage closure)
    connectingVpsRef.current = true;
    pendingLabelRef.current = label;
    pendingHostRef.current = form.host;
    setConnecting(true);
    setConnectError(null);
    setConnectOk(false);
    // Dialog stays open — closes automatically on success or user can dismiss on error
    wsRef.current.send(JSON.stringify({
      type: MSG.SSH_CONNECT,
      host: form.host, port: Number(form.port) || 22,
      username: form.username,
      password: form.password || undefined,
      privateKey: form.privateKey || undefined,
    }));
  };

  const handleSshDisconnect = () => {
    sendMsg({ type: MSG.SSH_DISCONNECT });
    setSshLabel(null);
    setVpsConnected(false, null);
    setVpsFiles([]);
  };

  const handleReconnect = () => {
    wsRef.current?.close();
    if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
    setTimeout(connect, 100);
  };

  const handleShowVpsFiles = () => {
    setSidebarTab("vps");
    setActiveTab("file");
  };

  return (
    <div className="flex flex-col h-full min-h-0 bg-[#0d1117] relative">
      {/* Toolbar */}
      <div className="flex items-center gap-2 px-3 py-1.5 border-b border-white/10 bg-[#161b22] shrink-0">
        <TerminalIcon className="w-3.5 h-3.5 text-[#7c3aed] shrink-0" />
        <span className="text-xs font-medium text-white/70 mr-auto">Terminal</span>

        {sshLabel ? (
          <>
            <div className="flex items-center gap-1.5 bg-emerald-500/10 border border-emerald-500/30 rounded px-2 py-0.5">
              <Server className="w-3 h-3 text-emerald-400" />
              <span className="text-xs text-emerald-300 font-mono">{sshLabel}</span>
              <button onClick={handleSshDisconnect} className="ml-0.5 text-white/40 hover:text-white/80">
                <X className="w-3 h-3" />
              </button>
            </div>
            <button
              title="Browse VPS files"
              onClick={handleShowVpsFiles}
              className="text-white/50 hover:text-white/90 transition-colors"
            >
              <FolderTree className="w-3.5 h-3.5" />
            </button>
          </>
        ) : (
          <Button
            size="sm" variant="outline"
            className="h-6 text-xs gap-1 px-2 border-white/10 bg-white/5 text-white/70 hover:bg-white/10 hover:text-white"
            onClick={() => setShowSshDialog(true)} disabled={!connected}
          >
            <Plus className="w-3 h-3" /> SSH VPS
          </Button>
        )}

        <div className={cn("flex items-center gap-1 text-xs", connected ? "text-emerald-400" : "text-red-400")}>
          {connected ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
        </div>
        <button
          onClick={() => {
            const sel = xtermRef.current?.getSelection();
            if (sel) {
              navigator.clipboard.writeText(sel).catch(() => {});
            }
          }}
          className="text-white/40 hover:text-white/80 transition-colors"
          title="Copy selected text"
        >
          <Clipboard className="w-3.5 h-3.5" />
        </button>
        <button onClick={handleReconnect} className="text-white/40 hover:text-white/80 transition-colors" title="Reconnect">
          <RefreshCw className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* xterm container — long-press (500ms) opens copy overlay on mobile */}
      <div
        className="flex-1 min-h-0 p-1 overflow-hidden"
        ref={termRef}
        onClick={focusTerminal}
        onTouchStart={() => {
          longPressTimerRef.current = setTimeout(() => {
            setShowCopyModal(true);
            // Pre-select all text after a brief paint delay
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

      {/* Copy modal — shows recent terminal output as selectable text */}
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
            <button
              className="text-white/50 hover:text-white text-xs px-2"
              onClick={() => setShowCopyModal(false)}
            >✕ Close</button>
          </div>
          <textarea
            ref={copyTextareaRef}
            className="flex-1 bg-[#0d1117] text-[#e6edf3] font-mono text-xs rounded border border-white/10 p-2 resize-none focus:outline-none"
            readOnly
            value={outputBufferRef.current}
          />
          <p className="text-[10px] text-white/30 text-center shrink-0">Long-press to select text, use device Copy. Tap "Copy All" to copy everything.</p>
        </div>
      )}

      {/* Mobile keyboard input bar — always visible on touch devices */}
      <div className="md:hidden shrink-0 border-t border-white/10 bg-[#161b22]">
        {/* Shortcut keys row + SSH button */}
        <div className="flex items-center gap-1 px-2 py-1 overflow-x-auto hide-scrollbar">
          {/* SSH connect/disconnect shortcut — always reachable on mobile */}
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

        {/* Text input row */}
        <div className="flex items-center gap-1.5 px-2 pb-2">
          <input
            ref={mobileInputRef}
            type="text"
            className="flex-1 h-9 rounded-lg bg-white/5 border border-white/10 px-3 text-sm text-white font-mono placeholder:text-white/30 focus:outline-none focus:border-purple-500/50 focus:bg-white/8"
            placeholder="Type command…"
            value={mobileInput}
            onChange={e => setMobileInput(e.target.value)}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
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

      {/* SSH Dialog */}
      <Dialog open={showSshDialog} onOpenChange={(open) => {
        if (!open) {
          // If user dismisses while connecting, cancel
          connectingVpsRef.current = false;
          setConnecting(false);
          setConnectError(null);
          setConnectOk(false);
        }
        setShowSshDialog(open);
      }}>
        <DialogContent className="w-[calc(100vw-2rem)] sm:max-w-md max-h-[85dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Server className="w-4 h-4 text-primary" />
              Connect to VPS via SSH
            </DialogTitle>
            <DialogDescription>
              Files will appear in the VPS tab in the sidebar once connected. AI can read any file you open.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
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
                className="w-full h-24 rounded-md border border-input bg-background px-3 py-2 font-mono resize-none focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-50"
                style={{ fontSize: "16px" }}
                placeholder={"-----BEGIN RSA PRIVATE KEY-----\n..."}
                value={form.privateKey}
                onChange={(e) => setForm((p) => ({ ...p, privateKey: e.target.value }))}
                disabled={connecting}
              />
            </div>

            {/* Connecting status */}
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

          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" className="h-11 text-base" onClick={() => {
              connectingVpsRef.current = false;
              setConnecting(false);
              setConnectError(null);
              setShowSshDialog(false);
            }}>Cancel</Button>
            <Button className="h-11 text-base gap-2" onClick={handleSshConnect} disabled={!form.host || connecting || connectOk}>
              {connecting ? <Loader2 className="w-4 h-4 animate-spin" /> : connectOk ? <CheckCircle2 className="w-4 h-4" /> : <Server className="w-4 h-4" />}
              {connecting ? "Connecting…" : connectOk ? "Connected" : connectError ? "Retry" : "Connect"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
