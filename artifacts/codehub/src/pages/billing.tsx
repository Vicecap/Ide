import React from "react";
import { useLocation } from "wouter";
import { useUser } from "@clerk/react";
import { Crown, CheckCircle2, Zap, ArrowLeft, ExternalLink } from "lucide-react";

export default function BillingPage() {
  const [, setLocation] = useLocation();
  const { user } = useUser();

  return (
    <div className="min-h-screen bg-[#0d1117] text-white p-5">
      <button
        onClick={() => setLocation("/workspace")}
        className="flex items-center gap-2 text-white/50 hover:text-white transition-colors mb-6 text-sm"
      >
        <ArrowLeft className="w-4 h-4" /> Back to workspace
      </button>

      <div className="max-w-sm mx-auto">
        <div className="flex items-center gap-2 mb-1">
          <Crown className="w-5 h-5 text-yellow-400" />
          <h1 className="text-xl font-bold">Upgrade to Pro</h1>
        </div>
        <p className="text-white/40 text-sm mb-6">
          Signed in as <span className="text-white/70">{user?.primaryEmailAddress?.emailAddress}</span>
        </p>

        {/* Current plan */}
        <div className="p-4 bg-white/[0.03] border border-white/10 rounded-2xl mb-4">
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm font-semibold">Current Plan</span>
            <span className="text-xs bg-white/10 px-2 py-0.5 rounded-full text-white/60">Free</span>
          </div>
          <ul className="space-y-1.5">
            {["2 VPS connections", "Monaco editor", "GitHub import", "DB explorer", "All 43 AI models"].map(f => (
              <li key={f} className="flex items-center gap-2 text-xs text-white/50">
                <CheckCircle2 className="w-3.5 h-3.5 text-white/25 shrink-0" /> {f}
              </li>
            ))}
          </ul>
        </div>

        {/* Pro plan */}
        <div className="p-4 bg-purple-950/30 border border-purple-500/30 rounded-2xl mb-6">
          <div className="flex items-center justify-between mb-1">
            <span className="text-sm font-semibold">Pro Plan</span>
            <span className="text-xs bg-purple-500 text-white px-2 py-0.5 rounded-full font-bold">Popular</span>
          </div>
          <div className="flex items-baseline gap-1 mb-3">
            <span className="text-2xl font-bold">$9</span>
            <span className="text-white/40 text-sm">/month</span>
          </div>
          <ul className="space-y-1.5 mb-5">
            {[
              "Unlimited VPS connections",
              "AI VPS Automation (deploy with AI)",
              "One-click deploy recipes",
              "Priority AI responses",
              "Everything in Free",
            ].map(f => (
              <li key={f} className="flex items-center gap-2 text-xs text-white/70">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0" /> {f}
              </li>
            ))}
          </ul>

          <div className="bg-purple-900/30 border border-purple-500/20 rounded-xl p-3 text-center">
            <Zap className="w-5 h-5 text-purple-400 mx-auto mb-1" />
            <p className="text-xs text-white/60 leading-relaxed">
              Stripe billing is coming soon. Connect Stripe in your integrations panel to enable payments.
            </p>
            <a
              href="https://dashboard.stripe.com"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs text-purple-400 hover:text-purple-300 mt-2 transition-colors"
            >
              Stripe Dashboard <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>

        <p className="text-[11px] text-white/25 text-center leading-relaxed">
          Billing powered by Stripe. Cancel anytime. All features unlock immediately after payment.
        </p>
      </div>
    </div>
  );
}
