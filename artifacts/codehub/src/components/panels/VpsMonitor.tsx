import React, { useEffect, useRef, useState, useCallback } from "react";
import {
  RefreshCw, Cpu, HardDrive, Database, Activity,
  Play, Square, RotateCcw, Trash2, FileText,
  AlertCircle, CheckCircle2, Loader2, ChevronDown, ChevronUp,
  Box, Container, Zap, Clock, MemoryStick,
} from "lucide-react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";
import { useWorkspaceStore, VpsAdvancedStats, Pm2Process, DockerContainer, CrashEntry, VpsActionResult } from "@/store/workspace";

interface Props {
  sendMsg: (msg: object) => void;
}

function Gauge({ label, pct, used, total, unit, color }: {
  label: string; pct: number; used: string | number; total: string | number; unit: string; color: string;
}) {
  const r = 26;
  const circ = 2 * Math.PI * r;
  const dash = circ * Math.min(pct, 100) / 100;
  return (
    <div className="flex flex-col items-center gap-1">
      <svg width={64} height={64} className="-rotate-90">
        <circle cx={32} cy={32} r={r} fill="none" stroke="rgba(255,255,255,0.07)" strokeWidth={5} />
        <circle
          cx={32} cy={32} r={r} fill="none"
          stroke={color} strokeWidth={5}
          strokeDasharray={`${dash} ${circ}`}
          strokeLinecap="round"
          style={{ transition: "stroke-dasharray 0.6s ease" }}
        />
      </svg>
      <div className="text-center -mt-1">
        <div className={cn("text-sm font-bold", color.startsWith("rgb") ? "text-white" : "")} style={{ color }}>
          {pct}%
        </div>
        <div className="text-[10px] text-white/50 leading-none">{used}{unit}/{total}{unit}</div>
        <div className="text-[10px] text-white/40 font-medium uppercase tracking-wide mt-0.5">{label}</div>
      </div>
    </div>
  );
}

function ActionBar({ actions, running, onAction }: {
  actions: { key: string; label: string; icon: React.ReactNode; danger?: boolean }[];
  running: string | null;
  onAction: (key: string) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1.5 pt-2 pb-1 px-2 border-t border-white/5">
      {actions.map((a) => (
        <button
          key={a.key}
          onClick={() => onAction(a.key)}
          disabled={running !== null}
          className={cn(
            "flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium transition-colors disabled:opacity-50",
            a.danger
              ? "bg-red-500/10 border border-red-500/30 text-red-400 hover:bg-red-500/20"
              : "bg-white/5 border border-white/10 text-white/70 hover:bg-white/10 hover:text-white"
          )}
        >
          {running === a.key
            ? <Loader2 className="w-3 h-3 animate-spin" />
            : a.icon}
          {a.label}
        </button>
      ))}
    </div>
  );
}

function ResultToast({ result, onClose }: { result: VpsActionResult; onClose: () => void }) {
  useEffect(() => {
    const t = setTimeout(onClose, 8000);
    return () => clearTimeout(t);
  }, [onClose]);

  return (
    <div className={cn(
      "fixed bottom-20 left-3 right-3 z-50 rounded-lg border p-3 shadow-xl text-xs",
      result.success
        ? "bg-emerald-950 border-emerald-500/30 text-emerald-300"
        : "bg-red-950 border-red-500/30 text-red-300"
    )}>
      <div className="flex items-center gap-2 mb-1.5">
        {result.success
          ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          : <AlertCircle className="w-3.5 h-3.5 text-red-400 shrink-0" />}
        <span className="font-medium">{result.action.replace(/_/g, " ")} {result.target && `— ${result.target}`}</span>
        <button onClick={onClose} className="ml-auto text-white/40 hover:text-white/70 text-base leading-none">×</button>
      </div>
      {result.output && (
        <pre className="text-[10px] text-white/50 whitespace-pre-wrap break-all max-h-24 overflow-y-auto font-mono leading-relaxed">
          {result.output.slice(0, 800)}
        </pre>
      )}
    </div>
  );
}

const PM2_STATUS_COLOR: Record<string, string> = {
  online: "#22c55e",
  stopping: "#f59e0b",
  stopped: "#6b7280",
  errored: "#ef4444",
  launching: "#3b82f6",
};

function pm2Actions(name: string, status: string) {
  const isOnline = status === "online";
  return [
    { key: "pm2_restart", label: "Restart", icon: <RotateCcw className="w-3 h-3" /> },
    isOnline
      ? { key: "pm2_stop", label: "Stop", icon: <Square className="w-3 h-3" /> }
      : { key: "pm2_start", label: "Start", icon: <Play className="w-3 h-3" /> },
    { key: "pm2_logs", label: "Logs", icon: <FileText className="w-3 h-3" /> },
    { key: "pm2_flush", label: "Flush logs", icon: <Trash2 className="w-3 h-3" /> },
    { key: "pm2_delete", label: "Delete", icon: <Trash2 className="w-3 h-3" />, danger: true },
  ];
}

function dockerActions(status: string) {
  const isUp = status.toLowerCase().startsWith("up");
  return [
    { key: "docker_restart", label: "Restart", icon: <RotateCcw className="w-3 h-3" /> },
    isUp
      ? { key: "docker_stop", label: "Stop", icon: <Square className="w-3 h-3" /> }
      : { key: "docker_start", label: "Start", icon: <Play className="w-3 h-3" /> },
    { key: "docker_logs", label: "Logs", icon: <FileText className="w-3 h-3" /> },
    { key: "docker_remove", label: "Remove", icon: <Trash2 className="w-3 h-3" />, danger: true },
  ];
}

function crashActions(unit: string) {
  const isService = unit.endsWith(".service") || !unit.includes(".");
  return [
    ...(isService ? [
      { key: "systemctl_restart", label: "Restart", icon: <RotateCcw className="w-3 h-3" /> },
      { key: "systemctl_status", label: "Status", icon: <Activity className="w-3 h-3" /> },
      { key: "journalctl_view", label: "View logs", icon: <FileText className="w-3 h-3" /> },
    ] : [
      { key: "journalctl_view", label: "View logs", icon: <FileText className="w-3 h-3" /> },
    ]),
  ];
}

export function VpsMonitor({ sendMsg }: Props) {
  const { vpsConnected, vpsAdvancedStats, setVpsAdvancedStats, vpsActionResult, setVpsActionResult } = useWorkspaceStore();
  const [loading, setLoading] = useState(false);
  const [expandedPm2, setExpandedPm2] = useState<string | null>(null);
  const [expandedDocker, setExpandedDocker] = useState<string | null>(null);
  const [expandedCrash, setExpandedCrash] = useState<number | null>(null);
  const [runningAction, setRunningAction] = useState<string | null>(null);
  const [showResult, setShowResult] = useState<VpsActionResult | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const refresh = useCallback(() => {
    if (!vpsConnected) return;
    setLoading(true);
    sendMsg({ type: "vps_advanced_stats" });
    setTimeout(() => setLoading(false), 5000);
  }, [vpsConnected, sendMsg]);

  useEffect(() => {
    if (!vpsConnected) return;
    refresh();
    pollRef.current = setInterval(refresh, 30_000);
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, [vpsConnected, refresh]);

  useEffect(() => {
    if (vpsAdvancedStats) setLoading(false);
  }, [vpsAdvancedStats]);

  useEffect(() => {
    if (vpsActionResult) {
      setRunningAction(null);
      setShowResult(vpsActionResult);
    }
  }, [vpsActionResult]);

  const execAction = useCallback((action: string, target: string) => {
    setRunningAction(action);
    sendMsg({ type: "vps_exec_action", action, target });
  }, [sendMsg]);

  const stats = vpsAdvancedStats;

  if (!vpsConnected) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-3 text-white/30 p-6">
        <Activity className="w-10 h-10" />
        <div className="text-sm font-medium text-white/50">Not connected to VPS</div>
        <div className="text-xs text-center">Connect via SSH to see live server monitoring</div>
      </div>
    );
  }

  const ramPct = stats && stats.ramTotal > 0 ? Math.round((stats.ramUsed / stats.ramTotal) * 100) : 0;
  const diskMB = stats ? parseInt(stats.diskUsed) : 0;
  const diskTotalMB = stats ? parseInt(stats.diskTotal) : 0;
  const diskPct = stats?.diskPercent ?? 0;

  const gaugeColor = (pct: number) =>
    pct > 85 ? "#ef4444" : pct > 60 ? "#f59e0b" : "#22c55e";

  return (
    <div className="flex flex-col h-full min-h-0 bg-[#0d1117] text-white relative">
      {/* Header */}
      <div className="flex items-center gap-2 px-3 py-2 border-b border-white/10 shrink-0">
        <Activity className="w-3.5 h-3.5 text-purple-400" />
        <span className="text-xs font-medium text-white/70">VPS Monitor</span>
        {stats && (
          <span className="text-[10px] text-white/30 ml-1">
            Updated {Math.round((Date.now() - stats.fetchedAt) / 1000)}s ago
          </span>
        )}
        <button
          onClick={refresh}
          disabled={loading}
          className="ml-auto text-white/40 hover:text-white/80 transition-colors disabled:opacity-40"
          title="Refresh"
        >
          <RefreshCw className={cn("w-3.5 h-3.5", loading && "animate-spin")} />
        </button>
      </div>

      <ScrollArea className="flex-1 min-h-0">
        <div className="p-3 space-y-4">
          {/* ── Resource Gauges ── */}
          {stats ? (
            <div className="flex items-start justify-around bg-white/[0.03] border border-white/10 rounded-xl py-4">
              <Gauge
                label="CPU" pct={stats.cpu}
                used={stats.cpu} total={100} unit="%"
                color={gaugeColor(stats.cpu)}
              />
              <Gauge
                label="RAM" pct={ramPct}
                used={Math.round(stats.ramUsed / 1024 * 10) / 10}
                total={Math.round(stats.ramTotal / 1024 * 10) / 10}
                unit="G"
                color={gaugeColor(ramPct)}
              />
              <Gauge
                label="Disk" pct={diskPct}
                used={diskMB > 1024 ? `${(diskMB / 1024).toFixed(1)}` : diskMB}
                total={diskTotalMB > 1024 ? `${(diskTotalMB / 1024).toFixed(1)}` : diskTotalMB}
                unit={diskMB > 1024 ? "G" : "M"}
                color={gaugeColor(diskPct)}
              />
            </div>
          ) : (
            <div className="flex items-center justify-center h-24 bg-white/[0.03] border border-white/10 rounded-xl">
              {loading
                ? <Loader2 className="w-5 h-5 animate-spin text-purple-400" />
                : <span className="text-white/30 text-xs">Loading…</span>}
            </div>
          )}

          {/* ── PM2 Processes ── */}
          <div>
            <div className="flex items-center gap-1.5 mb-2">
              <Zap className="w-3.5 h-3.5 text-yellow-400" />
              <span className="text-xs font-semibold text-white/60 uppercase tracking-wide">PM2 Processes</span>
              {stats && <span className="text-[10px] text-white/30 ml-1">({stats.pm2.length})</span>}
            </div>

            {!stats ? (
              <div className="text-xs text-white/30 text-center py-3">Loading…</div>
            ) : stats.pm2.length === 0 ? (
              <div className="text-xs text-white/30 text-center py-3 bg-white/[0.02] border border-white/5 rounded-lg">
                No PM2 processes found (pm2 may not be installed)
              </div>
            ) : (
              <div className="space-y-1">
                {stats.pm2.map((proc: Pm2Process) => {
                  const key = `pm2_${proc.id}_${proc.name}`;
                  const expanded = expandedPm2 === key;
                  const color = PM2_STATUS_COLOR[proc.status] ?? "#6b7280";
                  return (
                    <div key={key} className="bg-white/[0.03] border border-white/10 rounded-lg overflow-hidden">
                      <button
                        className="w-full flex items-center gap-2 px-3 py-2.5 text-left active:bg-white/5"
                        onClick={() => setExpandedPm2(expanded ? null : key)}
                      >
                        <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: color }} />
                        <span className="flex-1 text-xs font-medium text-white/90 truncate">{proc.name}</span>
                        <span className="text-[10px] shrink-0" style={{ color }}>{proc.status}</span>
                        <div className="flex items-center gap-2 text-[10px] text-white/40 shrink-0">
                          <span title="CPU">{proc.cpu}%</span>
                          <span title="Memory">{proc.mem}M</span>
                          <span title="Restarts" className={proc.restarts > 5 ? "text-red-400" : ""}>{proc.restarts}↺</span>
                          <span title="Uptime">{proc.uptime}</span>
                        </div>
                        {expanded
                          ? <ChevronUp className="w-3 h-3 text-white/30 shrink-0" />
                          : <ChevronDown className="w-3 h-3 text-white/30 shrink-0" />}
                      </button>
                      {expanded && (
                        <ActionBar
                          actions={pm2Actions(proc.name, proc.status)}
                          running={runningAction}
                          onAction={(action) => execAction(action, proc.name)}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* ── Docker Containers ── */}
          <div>
            <div className="flex items-center gap-1.5 mb-2">
              <Container className="w-3.5 h-3.5 text-blue-400" />
              <span className="text-xs font-semibold text-white/60 uppercase tracking-wide">Docker</span>
              {stats && <span className="text-[10px] text-white/30 ml-1">({stats.docker.length})</span>}
            </div>

            {!stats ? (
              <div className="text-xs text-white/30 text-center py-3">Loading…</div>
            ) : stats.docker.length === 0 ? (
              <div className="text-xs text-white/30 text-center py-3 bg-white/[0.02] border border-white/5 rounded-lg">
                No Docker containers found (docker may not be installed)
              </div>
            ) : (
              <div className="space-y-1">
                {stats.docker.map((c: DockerContainer) => {
                  const expanded = expandedDocker === c.id;
                  const isUp = c.status.toLowerCase().startsWith("up");
                  return (
                    <div key={c.id} className="bg-white/[0.03] border border-white/10 rounded-lg overflow-hidden">
                      <button
                        className="w-full flex items-center gap-2 px-3 py-2.5 text-left active:bg-white/5"
                        onClick={() => setExpandedDocker(expanded ? null : c.id)}
                      >
                        <span className={cn("w-2 h-2 rounded-full shrink-0", isUp ? "bg-emerald-400" : "bg-red-500")} />
                        <span className="flex-1 min-w-0">
                          <div className="text-xs font-medium text-white/90 truncate">{c.name}</div>
                          <div className="text-[10px] text-white/30 truncate">{c.image}</div>
                        </span>
                        <div className="text-right shrink-0">
                          <div className={cn("text-[10px] font-medium", isUp ? "text-emerald-400" : "text-red-400")}>
                            {isUp ? "running" : "stopped"}
                          </div>
                          {c.ports && <div className="text-[10px] text-white/30 truncate max-w-[80px]">{c.ports.split(",")[0]}</div>}
                        </div>
                        {expanded
                          ? <ChevronUp className="w-3 h-3 text-white/30 shrink-0" />
                          : <ChevronDown className="w-3 h-3 text-white/30 shrink-0" />}
                      </button>
                      {expanded && (
                        <ActionBar
                          actions={dockerActions(c.status)}
                          running={runningAction}
                          onAction={(action) => execAction(action, c.name)}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* ── Recent Crashes / Errors ── */}
          <div>
            <div className="flex items-center gap-1.5 mb-2">
              <AlertCircle className="w-3.5 h-3.5 text-red-400" />
              <span className="text-xs font-semibold text-white/60 uppercase tracking-wide">Recent Errors</span>
              {stats && <span className="text-[10px] text-white/30 ml-1">({stats.crashes.length})</span>}
            </div>

            {!stats ? (
              <div className="text-xs text-white/30 text-center py-3">Loading…</div>
            ) : stats.crashes.length === 0 ? (
              <div className="flex items-center gap-2 justify-center py-3 bg-emerald-950/30 border border-emerald-500/20 rounded-lg">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                <span className="text-xs text-emerald-400">No recent system errors</span>
              </div>
            ) : (
              <div className="space-y-1">
                {stats.crashes.map((c: CrashEntry, i: number) => {
                  const expanded = expandedCrash === i;
                  const actions = crashActions(c.unit);
                  return (
                    <div key={i} className="bg-red-950/20 border border-red-500/15 rounded-lg overflow-hidden">
                      <button
                        className="w-full flex items-start gap-2 px-3 py-2 text-left active:bg-white/5"
                        onClick={() => setExpandedCrash(expanded ? null : i)}
                      >
                        <AlertCircle className="w-3 h-3 text-red-400 shrink-0 mt-0.5" />
                        <div className="flex-1 min-w-0">
                          <div className="text-[11px] font-medium text-red-300 truncate">{c.unit}</div>
                          <div className="text-[10px] text-white/40 truncate mt-0.5">{c.message}</div>
                          {c.time && <div className="text-[10px] text-white/25 mt-0.5">{c.time}</div>}
                        </div>
                        {expanded
                          ? <ChevronUp className="w-3 h-3 text-white/30 shrink-0 mt-0.5" />
                          : <ChevronDown className="w-3 h-3 text-white/30 shrink-0 mt-0.5" />}
                      </button>
                      {expanded && actions.length > 0 && (
                        <ActionBar
                          actions={actions}
                          running={runningAction}
                          onAction={(action) => execAction(action, c.unit)}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* bottom spacer */}
          <div className="h-4" />
        </div>
      </ScrollArea>

      {/* Action result toast */}
      {showResult && (
        <ResultToast
          result={showResult}
          onClose={() => { setShowResult(null); setVpsActionResult(null); }}
        />
      )}
    </div>
  );
}
