import React from "react";
import { useLocation } from "wouter";
import { Code2, Terminal, Bot, Database, Github, Server, Zap, Shield, ArrowRight, CheckCircle2, Cloud } from "lucide-react";

const FEATURES = [
  { icon: <Bot className="w-5 h-5" />, title: "43 AI Models", desc: "GPT-4o, Claude, Gemini, Llama & more. AI that writes, explains, and deploys your code.", color: "text-purple-400" },
  { icon: <Terminal className="w-5 h-5" />, title: "SSH + VPS Monitor", desc: "Live terminal, CPU/RAM/disk gauges, PM2 & Docker management with one-tap actions.", color: "text-green-400" },
  { icon: <Zap className="w-5 h-5" />, title: "AI Automation", desc: "Say 'Deploy my Node app' — AI SSHes in, installs deps, configures nginx, starts PM2.", color: "text-yellow-400" },
  { icon: <Cloud className="w-5 h-5" />, title: "One-Click Deploy", desc: "Git pull → build → restart. Configure once, deploy any time with a single button.", color: "text-blue-400" },
  { icon: <Github className="w-5 h-5" />, title: "GitHub Import", desc: "Import any public or private repo instantly. Browse, edit, and push changes.", color: "text-white/70" },
  { icon: <Database className="w-5 h-5" />, title: "DB Explorer", desc: "Connect to your PostgreSQL database, run queries, browse tables in the browser.", color: "text-orange-400" },
];

const PLANS = [
  {
    name: "Free",
    price: "$0",
    desc: "Get started",
    features: ["2 VPS connections", "Monaco code editor", "GitHub import", "DB explorer", "All 43 AI models"],
    cta: "Start for free",
    highlight: false,
  },
  {
    name: "Pro",
    price: "$9",
    period: "/mo",
    desc: "For power users",
    features: ["Unlimited VPS connections", "AI VPS Automation", "One-click deploy", "Priority AI responses", "Everything in Free"],
    cta: "Upgrade to Pro",
    highlight: true,
  },
];

export default function LandingPage() {
  const [, setLocation] = useLocation();

  return (
    <div className="min-h-screen bg-[#0d1117] text-white overflow-y-auto">
      {/* Nav */}
      <nav className="flex items-center justify-between px-5 py-4 border-b border-white/10 sticky top-0 bg-[#0d1117]/90 backdrop-blur z-10">
        <div className="flex items-center gap-2">
          <Code2 className="w-6 h-6 text-[#7c3aed]" />
          <span className="font-bold text-lg">CodeHub</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setLocation("/sign-in")}
            className="px-3 py-1.5 text-sm text-white/70 hover:text-white transition-colors"
          >Log in</button>
          <button
            onClick={() => setLocation("/sign-up")}
            className="px-3 py-1.5 text-sm bg-[#7c3aed] hover:bg-[#6d28d9] rounded-lg font-medium transition-colors"
          >Sign up free</button>
        </div>
      </nav>

      {/* Hero */}
      <section className="px-5 py-16 text-center">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-purple-500/10 border border-purple-500/20 text-purple-300 text-xs font-medium mb-6">
          <Zap className="w-3 h-3" /> VS Code-style coding hub with AI
        </div>
        <h1 className="text-4xl font-bold leading-tight mb-4">
          Code, Deploy & Manage<br />
          <span className="text-[#7c3aed]">your VPS with AI</span>
        </h1>
        <p className="text-white/50 text-base max-w-sm mx-auto mb-8 leading-relaxed">
          A full VS Code-style studio in your browser. AI chat, SSH terminal, live server monitoring, one-click deployments.
        </p>
        <div className="flex flex-col gap-3 items-center">
          <button
            onClick={() => setLocation("/sign-up")}
            className="flex items-center gap-2 px-6 py-3 bg-[#7c3aed] hover:bg-[#6d28d9] rounded-xl font-semibold text-white transition-colors shadow-lg shadow-purple-900/40"
          >
            Start coding for free <ArrowRight className="w-4 h-4" />
          </button>
          <button
            onClick={() => setLocation("/sign-in")}
            className="text-sm text-white/40 hover:text-white/70 transition-colors"
          >Already have an account? Log in</button>
        </div>
      </section>

      {/* Features */}
      <section className="px-5 py-8">
        <h2 className="text-xl font-bold mb-6 text-center">Everything you need</h2>
        <div className="space-y-3">
          {FEATURES.map((f) => (
            <div key={f.title} className="flex items-start gap-4 p-4 bg-white/[0.03] border border-white/10 rounded-xl">
              <div className={`mt-0.5 ${f.color} shrink-0`}>{f.icon}</div>
              <div>
                <div className="font-semibold text-sm mb-1">{f.title}</div>
                <div className="text-xs text-white/50 leading-relaxed">{f.desc}</div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Pricing */}
      <section className="px-5 py-8">
        <h2 className="text-xl font-bold mb-2 text-center">Simple pricing</h2>
        <p className="text-white/40 text-sm text-center mb-6">Start free, upgrade when you need more</p>
        <div className="space-y-4">
          {PLANS.map((plan) => (
            <div
              key={plan.name}
              className={`p-5 rounded-2xl border ${plan.highlight ? "bg-purple-950/30 border-purple-500/30" : "bg-white/[0.03] border-white/10"}`}
            >
              <div className="flex items-center justify-between mb-1">
                <div className="font-bold text-lg">{plan.name}</div>
                {plan.highlight && (
                  <span className="text-[10px] font-bold uppercase tracking-wide bg-purple-500 text-white px-2 py-0.5 rounded-full">Popular</span>
                )}
              </div>
              <div className="flex items-baseline gap-1 mb-1">
                <span className="text-3xl font-bold">{plan.price}</span>
                {plan.period && <span className="text-white/40 text-sm">{plan.period}</span>}
              </div>
              <div className="text-white/40 text-xs mb-4">{plan.desc}</div>
              <ul className="space-y-2 mb-5">
                {plan.features.map((f) => (
                  <li key={f} className="flex items-center gap-2 text-sm">
                    <CheckCircle2 className={`w-4 h-4 shrink-0 ${plan.highlight ? "text-purple-400" : "text-white/30"}`} />
                    <span className="text-white/70">{f}</span>
                  </li>
                ))}
              </ul>
              <button
                onClick={() => setLocation(plan.highlight ? "/sign-up" : "/sign-up")}
                className={`w-full py-2.5 rounded-xl font-semibold text-sm transition-colors ${plan.highlight ? "bg-[#7c3aed] hover:bg-[#6d28d9] text-white" : "bg-white/5 hover:bg-white/10 text-white/70"}`}
              >
                {plan.cta}
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Footer */}
      <footer className="px-5 py-8 border-t border-white/10 text-center text-white/30 text-xs space-y-1">
        <div className="flex items-center justify-center gap-2 mb-2">
          <Shield className="w-3 h-3" />
          <span>Secure auth • Your code stays yours</span>
        </div>
        <div>© {new Date().getFullYear()} CodeHub. Built for developers.</div>
      </footer>
    </div>
  );
}
