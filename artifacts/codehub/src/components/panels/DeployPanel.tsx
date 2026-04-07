import React, { useState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Label } from "@/components/ui/label";
import {
  Rocket, Settings, CheckCircle2, XCircle, Clock,
  ChevronDown, ChevronRight, Eye, EyeOff, Loader2, Wifi,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface LogLine { time: string; text: string; type: "info" | "success" | "error" | "warn" }

const LS_KEY = "codehub_deploy_cfg";

function loadCfg() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    return raw ? JSON.parse(raw) as { apiUrl: string; authToken: string; method: string } : { apiUrl: "", authToken: "", method: "POST" };
  } catch { return { apiUrl: "", authToken: "", method: "POST" }; }
}

function saveCfg(v: { apiUrl: string; authToken: string; method: string }) {
  localStorage.setItem(LS_KEY, JSON.stringify(v));
}

export function DeployPanel() {
  const [cfg, setCfg] = useState(loadCfg);
  const [showToken, setShowToken] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [deploying, setDeploying] = useState(false);
  const [lastStatus, setLastStatus] = useState<"idle" | "success" | "error">("idle");
  const [logs, setLogs] = useState<LogLine[]>([]);
  const [history, setHistory] = useState<{ time: string; status: "success" | "error"; url: string }[]>([]);
  const logsEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    logsEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [logs]);

  const addLog = (text: string, type: LogLine["type"] = "info") => {
    setLogs(prev => [...prev, { time: new Date().toLocaleTimeString(), text, type }]);
  };

  const handleDeploy = async () => {
    if (!cfg.apiUrl.trim()) {
      setShowSettings(true);
      addLog("⚠ No deploy API URL configured — open Settings and enter your API URL.", "warn");
      return;
    }

    setDeploying(true);
    setLastStatus("idle");
    addLog(`→ Calling deploy API: ${cfg.apiUrl}`, "info");

    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (cfg.authToken.trim()) headers["Authorization"] = `Bearer ${cfg.authToken.trim()}`;

    try {
      const resp = await fetch(cfg.apiUrl.trim(), {
        method: cfg.method || "POST",
        headers,
        body: JSON.stringify({ timestamp: new Date().toISOString() }),
      });

      const bodyText = await resp.text();
      let parsed: unknown;
      try { parsed = JSON.parse(bodyText); } catch { parsed = null; }

      if (resp.ok) {
        addLog(`✓ Deploy triggered — HTTP ${resp.status}`, "success");
        if (parsed && typeof parsed === "object") {
          const p = parsed as Record<string, unknown>;
          if (p.message) addLog(String(p.message), "info");
          if (p.url) addLog(`URL: ${String(p.url)}`, "info");
          if (p.logs && Array.isArray(p.logs)) {
            (p.logs as string[]).forEach(l => addLog(l, "info"));
          }
        } else if (bodyText.trim()) {
          addLog(bodyText.slice(0, 500), "info");
        }
        setLastStatus("success");
        setHistory(prev => [{ time: new Date().toLocaleTimeString(), status: "success", url: cfg.apiUrl }, ...prev.slice(0, 9)]);
      } else {
        addLog(`✗ Deploy failed — HTTP ${resp.status}`, "error");
        if (bodyText.trim()) addLog(bodyText.slice(0, 500), "error");
        setLastStatus("error");
        setHistory(prev => [{ time: new Date().toLocaleTimeString(), status: "error", url: cfg.apiUrl }, ...prev.slice(0, 9)]);
      }
    } catch (err) {
      addLog(`✗ Network error: ${String(err)}`, "error");
      setLastStatus("error");
      setHistory(prev => [{ time: new Date().toLocaleTimeString(), status: "error", url: cfg.apiUrl }, ...prev.slice(0, 9)]);
    } finally {
      setDeploying(false);
    }
  };

  const updateCfg = (patch: Partial<typeof cfg>) => {
    const next = { ...cfg, ...patch };
    setCfg(next);
    saveCfg(next);
  };

  const lineColor = (type: LogLine["type"]) => {
    if (type === "success") return "text-green-400";
    if (type === "error") return "text-red-400";
    if (type === "warn") return "text-amber-400";
    return "text-gray-300";
  };

  return (
    <div className="flex h-full w-full flex-col md:flex-row">
      {/* Left panel — controls */}
      <div className="w-full md:w-72 border-b md:border-b-0 md:border-r border-border bg-card/30 flex flex-col gap-4 p-4 overflow-y-auto shrink-0">

        {/* Status indicator */}
        <div className="flex items-center gap-2">
          <div className={cn("w-2.5 h-2.5 rounded-full shrink-0", {
            "bg-muted-foreground/30": lastStatus === "idle",
            "bg-green-500 animate-pulse": lastStatus === "success",
            "bg-red-500": lastStatus === "error",
          })} />
          <span className="text-xs text-muted-foreground">
            {lastStatus === "idle" ? "Ready to deploy" : lastStatus === "success" ? "Last deploy succeeded" : "Last deploy failed"}
          </span>
        </div>

        {/* Deploy button */}
        <Button
          size="lg"
          className="w-full gap-2"
          disabled={deploying}
          onClick={handleDeploy}
        >
          {deploying
            ? <><Loader2 className="w-4 h-4 animate-spin" />Deploying…</>
            : <><Rocket className="w-4 h-4" />Deploy Now</>
          }
        </Button>

        {/* Settings collapsible */}
        <div className="border border-border rounded-lg overflow-hidden">
          <button
            className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-muted-foreground hover:bg-accent/50 transition-colors"
            onClick={() => setShowSettings(!showSettings)}
          >
            <Settings className="w-3.5 h-3.5" />
            API Settings
            {showSettings ? <ChevronDown className="w-3 h-3 ml-auto" /> : <ChevronRight className="w-3 h-3 ml-auto" />}
          </button>
          {showSettings && (
            <div className="p-3 flex flex-col gap-3 border-t border-border bg-background/30">
              <div className="flex flex-col gap-1.5">
                <Label className="text-xs text-muted-foreground">Deploy API URL</Label>
                <Input
                  placeholder="https://your-server.com/api/deploy"
                  value={cfg.apiUrl}
                  onChange={e => updateCfg({ apiUrl: e.target.value })}
                  className="text-xs font-mono h-8"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label className="text-xs text-muted-foreground">Auth Token (optional)</Label>
                <div className="relative">
                  <Input
                    type={showToken ? "text" : "password"}
                    placeholder="Bearer token / API key"
                    value={cfg.authToken}
                    onChange={e => updateCfg({ authToken: e.target.value })}
                    className="text-xs font-mono h-8 pr-8"
                  />
                  <button
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    onClick={() => setShowToken(!showToken)}
                  >
                    {showToken ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label className="text-xs text-muted-foreground">HTTP Method</Label>
                <div className="flex gap-1">
                  {["POST", "GET"].map(m => (
                    <button
                      key={m}
                      onClick={() => updateCfg({ method: m })}
                      className={cn("flex-1 text-xs py-1 rounded border transition-colors", {
                        "bg-primary/15 text-primary border-primary/30": cfg.method === m,
                        "text-muted-foreground border-border hover:bg-accent": cfg.method !== m,
                      })}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Deploy history */}
        {history.length > 0 && (
          <div>
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2">History</p>
            <div className="flex flex-col gap-1.5">
              {history.map((h, i) => (
                <div key={i} className="flex items-center gap-2 text-xs text-muted-foreground">
                  {h.status === "success"
                    ? <CheckCircle2 className="w-3.5 h-3.5 text-green-500 shrink-0" />
                    : <XCircle className="w-3.5 h-3.5 text-red-500 shrink-0" />}
                  <Clock className="w-3 h-3 shrink-0 opacity-50" />
                  <span>{h.time}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Right panel — live logs */}
      <div className="flex-1 bg-[#0d1117] flex flex-col min-h-0 min-w-0">
        <div className="h-9 border-b border-white/10 flex items-center justify-between px-4 bg-black/20 shrink-0">
          <div className="flex items-center gap-2 text-xs font-mono text-muted-foreground">
            <Wifi className="w-3 h-3" />
            Deploy Log
          </div>
          {logs.length > 0 && (
            <button
              className="text-xs text-muted-foreground hover:text-foreground transition-colors"
              onClick={() => setLogs([])}
            >
              Clear
            </button>
          )}
        </div>
        <ScrollArea className="flex-1 p-4 font-mono text-xs">
          {logs.length === 0 ? (
            <div className="text-muted-foreground/40 italic">
              Configure your deploy API URL in Settings, then hit Deploy Now.
            </div>
          ) : (
            <div className="flex flex-col gap-0.5">
              {logs.map((l, i) => (
                <div key={i} className={cn("flex gap-2", lineColor(l.type))}>
                  <span className="opacity-40 shrink-0">{l.time}</span>
                  <span className="whitespace-pre-wrap break-all">{l.text}</span>
                </div>
              ))}
              <div ref={logsEndRef} />
            </div>
          )}
        </ScrollArea>
      </div>
    </div>
  );
}
