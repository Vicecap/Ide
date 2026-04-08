import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  Zap, Play, Loader2, CheckCircle2, AlertCircle, ChevronDown, ChevronRight,
  RotateCcw, Cloud, GitBranch, Hammer, Rocket, Bot, Send, Settings, X,
} from "lucide-react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";
import { useWorkspaceStore } from "@/store/workspace";

interface AutoStep {
  step: string;
  cmd: string;
  status: "pending" | "running" | "done" | "error";
  output?: string;
}

interface Props {
  sendMsg: (msg: object) => void;
}

function StepList({ steps }: { steps: AutoStep[] }) {
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  const toggle = (i: number) => setExpanded(s => { const n = new Set(s); n.has(i) ? n.delete(i) : n.add(i); return n; });

  return (
    <div className="space-y-1.5">
      {steps.map((s, i) => (
        <div key={i} className={cn(
          "border rounded-lg overflow-hidden transition-colors",
          s.status === "done" && "border-emerald-500/20 bg-emerald-950/10",
          s.status === "error" && "border-red-500/20 bg-red-950/10",
          s.status === "running" && "border-blue-500/30 bg-blue-950/10",
          s.status === "pending" && "border-white/10 bg-white/[0.02]",
        )}>
          <button
            className="w-full flex items-center gap-2.5 px-3 py-2 text-left"
            onClick={() => s.output && toggle(i)}
          >
            <span className="shrink-0">
              {s.status === "done" && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />}
              {s.status === "error" && <AlertCircle className="w-3.5 h-3.5 text-red-400" />}
              {s.status === "running" && <Loader2 className="w-3.5 h-3.5 text-blue-400 animate-spin" />}
              {s.status === "pending" && <span className="w-3.5 h-3.5 rounded-full border border-white/20 inline-block" />}
            </span>
            <span className="flex-1 min-w-0">
              <div className={cn("text-xs font-medium truncate",
                s.status === "done" && "text-emerald-300",
                s.status === "error" && "text-red-300",
                s.status === "running" && "text-blue-300",
                s.status === "pending" && "text-white/50",
              )}>{s.step}</div>
              <div className="text-[10px] text-white/30 font-mono truncate">{s.cmd.slice(0, 60)}{s.cmd.length > 60 ? "…" : ""}</div>
            </span>
            {s.output && (expanded.has(i)
              ? <ChevronDown className="w-3 h-3 text-white/30 shrink-0" />
              : <ChevronRight className="w-3 h-3 text-white/30 shrink-0" />)}
          </button>
          {s.output && expanded.has(i) && (
            <pre className="px-3 pb-2.5 text-[10px] text-white/50 font-mono whitespace-pre-wrap break-all leading-relaxed border-t border-white/5 pt-2 max-h-32 overflow-y-auto">
              {s.output.slice(0, 1500)}
            </pre>
          )}
        </div>
      ))}
    </div>
  );
}

export function AiAutoPanel({ sendMsg }: Props) {
  const { vpsConnected, vpsActionResult, setVpsActionResult, selectedModel } = useWorkspaceStore();

  // ── AI Automation state ──
  const [goal, setGoal] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [steps, setSteps] = useState<AutoStep[]>([]);
  const [running, setRunning] = useState(false);
  const stepsRef = useRef<AutoStep[]>([]);
  const currentStepRef = useRef(-1);
  const modeRef = useRef<"ai" | "deploy" | null>(null);

  // ── Deploy Recipe state ──
  const [showConfig, setShowConfig] = useState(false);
  const [gitDir, setGitDir] = useState("/var/www/app");
  const [buildCmd, setBuildCmd] = useState("npm install && npm run build");
  const [restartCmd, setRestartCmd] = useState("pm2 restart app || pm2 start app.js --name app");
  const [deploySteps, setDeploySteps] = useState<AutoStep[]>([]);
  const [deploying, setDeploying] = useState(false);

  const execStep = useCallback((index: number, stepList: AutoStep[], mode: "ai" | "deploy") => {
    const step = stepList[index];
    if (!step) return;
    modeRef.current = mode;
    currentStepRef.current = index;
    const updated = stepList.map((s, i) => i === index ? { ...s, status: "running" as const } : s);
    stepsRef.current = updated;
    if (mode === "ai") setSteps(updated);
    else setDeploySteps(updated);
    sendMsg({ type: "vps_exec_action", action: "exec", target: step.cmd });
  }, [sendMsg]);

  useEffect(() => {
    if (!vpsActionResult || modeRef.current === null) return;
    const mode = modeRef.current;
    const idx = currentStepRef.current;
    const list = stepsRef.current;
    if (idx < 0 || idx >= list.length) return;

    const updated = list.map((s, i) => i === idx
      ? { ...s, status: vpsActionResult.success ? "done" as const : "error" as const, output: vpsActionResult.output }
      : s
    );
    stepsRef.current = updated;
    if (mode === "ai") setSteps(updated);
    else setDeploySteps(updated);

    setVpsActionResult(null);

    if (!vpsActionResult.success) {
      if (mode === "ai") setRunning(false);
      else setDeploying(false);
      modeRef.current = null;
      currentStepRef.current = -1;
      return;
    }

    const next = idx + 1;
    if (next < updated.length) {
      setTimeout(() => execStep(next, updated, mode), 400);
    } else {
      if (mode === "ai") setRunning(false);
      else setDeploying(false);
      modeRef.current = null;
      currentStepRef.current = -1;
    }
  }, [vpsActionResult, execStep, setVpsActionResult]);

  const handleGeneratePlan = async () => {
    if (!goal.trim() || aiLoading) return;
    setAiLoading(true);
    setAiError(null);
    setSteps([]);
    try {
      const model = selectedModel || "openai/gpt-4o-mini";
      const res = await fetch("/api/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model,
          messages: [
            {
              role: "system",
              content: `You are a Linux/VPS automation expert. Convert the user's task into a step-by-step plan as a JSON array. Each object must have "step" (short title, max 50 chars) and "cmd" (exact bash command to run). Commands should be safe, non-interactive, and suitable for execution over SSH. Use '2>&1' to capture output. Return ONLY a JSON array, no markdown fences, no explanation, nothing else. Example: [{"step":"Install Node.js","cmd":"curl -fsSL https://deb.nodesource.com/setup_18.x | bash - && apt-get install -y nodejs 2>&1"}]`,
            },
            { role: "user", content: goal.trim() },
          ],
        }),
      });
      if (!res.ok) throw new Error(`API error ${res.status}`);
      const data = await res.json();
      const content = data.choices?.[0]?.message?.content?.trim() ?? "";
      const m = content.match(/\[[\s\S]*\]/);
      if (!m) throw new Error("AI returned an unexpected format");
      const plan: { step: string; cmd: string }[] = JSON.parse(m[0]);
      if (!Array.isArray(plan) || plan.length === 0) throw new Error("AI returned an empty plan");
      const newSteps: AutoStep[] = plan.map(s => ({ step: s.step, cmd: s.cmd, status: "pending" }));
      setSteps(newSteps);
      stepsRef.current = newSteps;
    } catch (e) {
      setAiError(e instanceof Error ? e.message : "Failed to generate plan");
    } finally {
      setAiLoading(false);
    }
  };

  const handleRunPlan = () => {
    if (!steps.length || running || !vpsConnected) return;
    const reset: AutoStep[] = steps.map(s => ({ ...s, status: "pending", output: undefined }));
    setSteps(reset);
    stepsRef.current = reset;
    setRunning(true);
    execStep(0, reset, "ai");
  };

  const handleDeploy = () => {
    if (deploying || !vpsConnected) return;
    const newSteps: AutoStep[] = [
      { step: "Pull latest code", cmd: `cd ${gitDir} && git fetch origin && git pull 2>&1`, status: "pending" },
      ...(buildCmd.trim() ? [{ step: "Build", cmd: `cd ${gitDir} && ${buildCmd} 2>&1`, status: "pending" as const }] : []),
      ...(restartCmd.trim() ? [{ step: "Restart app", cmd: restartCmd, status: "pending" as const }] : []),
    ];
    setDeploySteps(newSteps);
    stepsRef.current = newSteps;
    setDeploying(true);
    execStep(0, newSteps, "deploy");
  };

  if (!vpsConnected) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-3 text-white/30 p-6">
        <Zap className="w-10 h-10" />
        <div className="text-sm font-medium text-white/50">Not connected to VPS</div>
        <div className="text-xs text-center">Connect via SSH to use AI automation and one-click deploy</div>
      </div>
    );
  }

  const allDone = steps.length > 0 && steps.every(s => s.status === "done");
  const deployAllDone = deploySteps.length > 0 && deploySteps.every(s => s.status === "done");
  const hasError = steps.some(s => s.status === "error");
  const deployHasError = deploySteps.some(s => s.status === "error");

  return (
    <ScrollArea className="h-full">
      <div className="p-3 space-y-4 pb-6">

        {/* ── One-Click Deploy ── */}
        <div>
          <div className="flex items-center gap-2 mb-2">
            <Rocket className="w-4 h-4 text-blue-400" />
            <span className="text-xs font-semibold text-white/60 uppercase tracking-wide">One-Click Deploy</span>
            <button
              onClick={() => setShowConfig(v => !v)}
              className="ml-auto text-white/30 hover:text-white/60 transition-colors"
              title="Configure"
            >
              <Settings className="w-3.5 h-3.5" />
            </button>
          </div>

          {showConfig && (
            <div className="mb-3 space-y-2 p-3 bg-white/[0.03] border border-white/10 rounded-xl">
              <div className="text-[11px] text-white/50 font-medium">Deploy Configuration</div>
              {[
                { label: "Git directory", icon: <GitBranch className="w-3 h-3" />, value: gitDir, set: setGitDir, ph: "/var/www/app" },
                { label: "Build command", icon: <Hammer className="w-3 h-3" />, value: buildCmd, set: setBuildCmd, ph: "npm run build" },
                { label: "Restart command", icon: <RotateCcw className="w-3 h-3" />, value: restartCmd, set: setRestartCmd, ph: "pm2 restart app" },
              ].map(({ label, icon, value, set, ph }) => (
                <div key={label}>
                  <div className="flex items-center gap-1.5 text-[10px] text-white/40 mb-0.5">{icon}{label}</div>
                  <input
                    className="w-full h-8 rounded-lg bg-white/5 border border-white/10 px-2.5 text-xs text-white font-mono placeholder:text-white/20 focus:outline-none focus:border-purple-500/50"
                    value={value} onChange={e => set(e.target.value)} placeholder={ph}
                    style={{ fontSize: "16px" }}
                    autoComplete="off" autoCorrect="off" autoCapitalize="none"
                  />
                </div>
              ))}
            </div>
          )}

          {deploySteps.length > 0 && (
            <div className="mb-3">
              <StepList steps={deploySteps} />
              {deployAllDone && (
                <div className="flex items-center gap-2 mt-2 text-xs text-emerald-400 bg-emerald-950/30 border border-emerald-500/20 rounded-lg px-3 py-2">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Deploy completed!
                </div>
              )}
              {deployHasError && (
                <div className="flex items-center gap-2 mt-2 text-xs text-red-400 bg-red-950/20 border border-red-500/20 rounded-lg px-3 py-2">
                  <AlertCircle className="w-3.5 h-3.5" /> Deploy failed on a step. Review output above.
                </div>
              )}
            </div>
          )}

          <button
            onClick={handleDeploy}
            disabled={deploying}
            className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 disabled:cursor-not-allowed text-sm font-semibold text-white transition-colors"
          >
            {deploying
              ? <><Loader2 className="w-4 h-4 animate-spin" />Deploying…</>
              : <><Cloud className="w-4 h-4" />Deploy</>}
          </button>
          <p className="text-[10px] text-white/25 text-center mt-1.5">
            Runs: git pull → build → restart
          </p>
        </div>

        <div className="h-px bg-white/10" />

        {/* ── AI Automation ── */}
        <div>
          <div className="flex items-center gap-2 mb-2">
            <Bot className="w-4 h-4 text-purple-400" />
            <span className="text-xs font-semibold text-white/60 uppercase tracking-wide">AI Automation</span>
          </div>
          <p className="text-[11px] text-white/35 mb-3 leading-relaxed">
            Describe a task in plain English. AI will generate a bash plan and execute it step-by-step.
          </p>

          <div className="flex gap-2 mb-3">
            <input
              type="text"
              className="flex-1 h-10 rounded-xl bg-white/5 border border-white/10 px-3 text-sm text-white placeholder:text-white/25 focus:outline-none focus:border-purple-500/50"
              placeholder="Deploy my Node app on port 3000…"
              value={goal}
              onChange={e => setGoal(e.target.value)}
              onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) handleGeneratePlan(); }}
              style={{ fontSize: "16px" }}
              autoComplete="off" autoCorrect="off" autoCapitalize="none"
              disabled={running}
            />
            <button
              onClick={handleGeneratePlan}
              disabled={aiLoading || running || !goal.trim()}
              className="h-10 w-10 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-40 flex items-center justify-center transition-colors shrink-0"
            >
              {aiLoading ? <Loader2 className="w-4 h-4 text-white animate-spin" /> : <Send className="w-4 h-4 text-white" />}
            </button>
          </div>

          {aiError && (
            <div className="flex items-center gap-2 text-xs text-red-400 bg-red-950/20 border border-red-500/20 rounded-lg px-3 py-2 mb-3">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" /> {aiError}
            </div>
          )}

          {steps.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="text-[11px] text-white/40">{steps.length} steps generated</div>
                <button
                  onClick={() => { setSteps([]); setGoal(""); }}
                  className="text-white/30 hover:text-white/60 transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <StepList steps={steps} />
              {allDone && (
                <div className="flex items-center gap-2 text-xs text-emerald-400 bg-emerald-950/30 border border-emerald-500/20 rounded-lg px-3 py-2">
                  <CheckCircle2 className="w-3.5 h-3.5" /> All steps completed!
                </div>
              )}
              {hasError && (
                <div className="flex items-center gap-2 text-xs text-red-400 bg-red-950/20 border border-red-500/20 rounded-lg px-3 py-2">
                  <AlertCircle className="w-3.5 h-3.5" /> Failed. Check the step output above.
                </div>
              )}
              <button
                onClick={handleRunPlan}
                disabled={running || !vpsConnected}
                className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-sm font-semibold text-white transition-colors"
              >
                {running
                  ? <><Loader2 className="w-4 h-4 animate-spin" />Running…</>
                  : <><Play className="w-4 h-4" />{hasError || allDone ? "Run Again" : "Execute Plan"}</>}
              </button>
            </div>
          )}

          {steps.length === 0 && !aiLoading && (
            <div className="space-y-2">
              <div className="text-[10px] text-white/30 font-medium uppercase tracking-wide mb-2">Quick templates</div>
              {[
                "Deploy my Node.js app with PM2",
                "Install and configure Nginx reverse proxy",
                "Set up SSL with Let's Encrypt",
                "Install Docker and start a container",
                "Update system packages and restart services",
              ].map(t => (
                <button
                  key={t}
                  onClick={() => setGoal(t)}
                  className="w-full text-left px-3 py-2 rounded-lg bg-white/[0.03] border border-white/8 text-xs text-white/50 hover:bg-white/[0.06] hover:text-white/70 transition-colors"
                >
                  {t}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </ScrollArea>
  );
}
