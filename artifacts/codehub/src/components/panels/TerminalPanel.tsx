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
} from "lucide-react";
import { cn } from "@/lib/utils";

const MSG_TYPE = {
  DATA: "data",
  RESIZE: "resize",
  SSH_CONNECT: "ssh_connect",
  SSH_DISCONNECT: "ssh_disconnect",
  STATUS: "status",
  ERROR: "error",
} as const;

interface SshSession {
  host: string;
  port: number;
  username: string;
  label: string;
}

function buildWsUrl(): string {
  const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
  const host = window.location.host;
  return `${proto}//${host}/api/terminal`;
}

export function TerminalPanel() {
  const termRef = useRef<HTMLDivElement>(null);
  const xtermRef = useRef<Terminal | null>(null);
  const fitAddonRef = useRef<FitAddon | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [connected, setConnected] = useState(false);
  const [sshConnected, setSshConnected] = useState<SshSession | null>(null);
  const [showSshDialog, setShowSshDialog] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [connecting, setConnecting] = useState(false);

  const [sshForm, setSshForm] = useState({
    host: "",
    port: "22",
    username: "root",
    password: "",
    privateKey: "",
  });

  const initTerminal = useCallback(() => {
    if (!termRef.current || xtermRef.current) return;

    const term = new Terminal({
      theme: {
        background: "#0d1117",
        foreground: "#e6edf3",
        cursor: "#7c3aed",
        cursorAccent: "#0d1117",
        selectionBackground: "#7c3aed44",
        black: "#484f58",
        red: "#ff7b72",
        green: "#3fb950",
        yellow: "#d29922",
        blue: "#58a6ff",
        magenta: "#bc8cff",
        cyan: "#39d353",
        white: "#b1bac4",
        brightBlack: "#6e7681",
        brightRed: "#ffa198",
        brightGreen: "#56d364",
        brightYellow: "#e3b341",
        brightBlue: "#79c0ff",
        brightMagenta: "#d2a8ff",
        brightCyan: "#56d364",
        brightWhite: "#f0f6fc",
      },
      fontFamily: '"Fira Code", "JetBrains Mono", "Cascadia Code", monospace',
      fontSize: 13,
      lineHeight: 1.4,
      cursorBlink: true,
      cursorStyle: "bar",
      scrollback: 5000,
      allowTransparency: true,
    });

    const fitAddon = new FitAddon();
    const webLinksAddon = new WebLinksAddon();
    term.loadAddon(fitAddon);
    term.loadAddon(webLinksAddon);

    term.open(termRef.current);
    fitAddon.fit();

    xtermRef.current = term;
    fitAddonRef.current = fitAddon;

    term.onData((data) => {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: MSG_TYPE.DATA, data }));
      }
    });

    term.onResize(({ cols, rows }) => {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: MSG_TYPE.RESIZE, cols, rows }));
      }
    });
  }, []);

  const connect = useCallback(() => {
    if (reconnectTimer.current) {
      clearTimeout(reconnectTimer.current);
    }

    const ws = new WebSocket(buildWsUrl());
    wsRef.current = ws;

    ws.onopen = () => {
      setConnected(true);
      if (xtermRef.current && fitAddonRef.current) {
        fitAddonRef.current.fit();
        const { cols, rows } = xtermRef.current;
        ws.send(JSON.stringify({ type: MSG_TYPE.RESIZE, cols, rows }));
      }
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data) as { type: string; data?: string };
        if (msg.type === MSG_TYPE.DATA || msg.type === MSG_TYPE.STATUS) {
          xtermRef.current?.write(msg.data ?? "");
        }
        if (msg.type === MSG_TYPE.ERROR) {
          xtermRef.current?.write(`\x1b[31m${msg.data ?? "Error"}\x1b[0m\r\n`);
        }
      } catch {
        xtermRef.current?.write(event.data);
      }
    };

    ws.onclose = () => {
      setConnected(false);
      setSshConnected(null);
      xtermRef.current?.write("\r\n\x1b[33mDisconnected. Reconnecting...\x1b[0m\r\n");
      reconnectTimer.current = setTimeout(connect, 3000);
    };

    ws.onerror = () => {
      setConnected(false);
    };
  }, []);

  useEffect(() => {
    initTerminal();
    connect();

    const handleResize = () => {
      fitAddonRef.current?.fit();
    };
    window.addEventListener("resize", handleResize);

    return () => {
      window.removeEventListener("resize", handleResize);
      if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
      wsRef.current?.close();
      xtermRef.current?.dispose();
      xtermRef.current = null;
    };
  }, [initTerminal, connect]);

  const handleSshConnect = () => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    setConnecting(true);

    const payload = {
      type: MSG_TYPE.SSH_CONNECT,
      host: sshForm.host,
      port: Number(sshForm.port) || 22,
      username: sshForm.username || "root",
      password: sshForm.password || undefined,
      privateKey: sshForm.privateKey || undefined,
    };

    wsRef.current.send(JSON.stringify(payload));
    setSshConnected({ host: sshForm.host, port: Number(sshForm.port) || 22, username: sshForm.username, label: `${sshForm.username}@${sshForm.host}` });
    setShowSshDialog(false);
    setConnecting(false);
    xtermRef.current?.focus();
  };

  const handleSshDisconnect = () => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: MSG_TYPE.SSH_DISCONNECT }));
    }
    setSshConnected(null);
  };

  const handleReconnect = () => {
    wsRef.current?.close();
    if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
    setTimeout(connect, 100);
  };

  return (
    <div className="flex flex-col h-full min-h-0 bg-[#0d1117]">
      {/* Toolbar */}
      <div className="flex items-center gap-2 px-3 py-1.5 border-b border-white/10 bg-[#161b22] shrink-0">
        <TerminalIcon className="w-3.5 h-3.5 text-[#7c3aed] shrink-0" />
        <span className="text-xs font-medium text-white/70 mr-auto">
          Terminal
        </span>

        {/* SSH Status */}
        {sshConnected ? (
          <div className="flex items-center gap-1.5 bg-emerald-500/10 border border-emerald-500/30 rounded px-2 py-0.5">
            <Server className="w-3 h-3 text-emerald-400" />
            <span className="text-xs text-emerald-300 font-mono">{sshConnected.label}</span>
            <button
              onClick={handleSshDisconnect}
              className="ml-0.5 text-white/40 hover:text-white/80 transition-colors"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        ) : (
          <Button
            size="sm"
            variant="outline"
            className="h-6 text-xs gap-1 px-2 border-white/10 bg-white/5 text-white/70 hover:bg-white/10 hover:text-white"
            onClick={() => setShowSshDialog(true)}
            disabled={!connected}
          >
            <Plus className="w-3 h-3" />
            SSH VPS
          </Button>
        )}

        {/* Connection indicator */}
        <div className={cn("flex items-center gap-1 text-xs", connected ? "text-emerald-400" : "text-red-400")}>
          {connected ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
        </div>

        <button
          onClick={handleReconnect}
          className="text-white/40 hover:text-white/80 transition-colors"
          title="Reconnect"
        >
          <RefreshCw className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* xterm container */}
      <div
        className="flex-1 min-h-0 p-1"
        ref={termRef}
        onClick={() => xtermRef.current?.focus()}
        style={{ overflow: "hidden" }}
      />

      {/* SSH Dialog */}
      <Dialog open={showSshDialog} onOpenChange={setShowSshDialog}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Server className="w-4 h-4 text-primary" />
              Connect to VPS via SSH
            </DialogTitle>
            <DialogDescription>
              Enter your server credentials. The AI can manage your VPS once connected.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2">
            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-2 space-y-1">
                <Label className="text-xs">Host / IP</Label>
                <Input
                  placeholder="192.168.1.1"
                  value={sshForm.host}
                  onChange={(e) => setSshForm((p) => ({ ...p, host: e.target.value }))}
                  className="h-8 font-mono text-sm"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Port</Label>
                <Input
                  placeholder="22"
                  value={sshForm.port}
                  onChange={(e) => setSshForm((p) => ({ ...p, port: e.target.value }))}
                  className="h-8 font-mono text-sm"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs">Username</Label>
              <Input
                placeholder="root"
                value={sshForm.username}
                onChange={(e) => setSshForm((p) => ({ ...p, username: e.target.value }))}
                className="h-8 font-mono text-sm"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs">Password (optional)</Label>
              <div className="relative">
                <Input
                  type={showKey ? "text" : "password"}
                  placeholder="Leave empty to use SSH key"
                  value={sshForm.password}
                  onChange={(e) => setSshForm((p) => ({ ...p, password: e.target.value }))}
                  className="h-8 pr-8 font-mono text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowKey((v) => !v)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  {showKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs">Private Key (optional, paste PEM content)</Label>
              <textarea
                className="w-full h-20 rounded-md border border-input bg-background px-3 py-2 text-xs font-mono resize-none focus:outline-none focus:ring-2 focus:ring-ring"
                placeholder="-----BEGIN RSA PRIVATE KEY-----&#10;..."
                value={sshForm.privateKey}
                onChange={(e) => setSshForm((p) => ({ ...p, privateKey: e.target.value }))}
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setShowSshDialog(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={handleSshConnect}
              disabled={!sshForm.host || connecting}
              className="gap-2"
            >
              {connecting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Server className="w-3.5 h-3.5" />}
              Connect
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
