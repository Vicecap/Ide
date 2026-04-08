import React, { useEffect, useState, useCallback } from "react";
import { useSearch } from "wouter";
import {
  Crown, Users, RefreshCw, Trash2, ArrowUpCircle, ArrowDownCircle,
  ShieldCheck, Search, ServerCrash, CheckCircle2, XCircle
} from "lucide-react";
import { cn } from "@/lib/utils";

interface AdminUser {
  id: string;
  email: string | null;
  name: string | null;
  plan: string;
  vpsCount: number;
  createdAt: string;
}

function apiUrl(path: string, key: string) {
  const base = import.meta.env.BASE_URL?.replace(/\/$/, "") || "";
  return `${base}/api/admin${path}?key=${encodeURIComponent(key)}`;
}

export default function AdminPage() {
  const search = useSearch();
  const params = new URLSearchParams(search);
  const key = params.get("key") ?? "";

  const [users, setUsers] = useState<AdminUser[]>([]);
  const [filtered, setFiltered] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);
  const [busy, setBusy] = useState<Record<string, boolean>>({});

  const showToast = (msg: string, ok = true) => {
    setToast({ msg, ok });
    setTimeout(() => setToast(null), 3000);
  };

  const fetchUsers = useCallback(async () => {
    if (!key) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(apiUrl("/users", key));
      if (res.status === 403) { setError("Invalid admin key"); setLoading(false); return; }
      const data = await res.json();
      setUsers(data);
      setFiltered(data);
    } catch {
      setError("Failed to reach server");
    } finally {
      setLoading(false);
    }
  }, [key]);

  useEffect(() => { fetchUsers(); }, [fetchUsers]);

  useEffect(() => {
    if (!query.trim()) { setFiltered(users); return; }
    const q = query.toLowerCase();
    setFiltered(users.filter(u =>
      u.email?.toLowerCase().includes(q) ||
      u.name?.toLowerCase().includes(q) ||
      u.id.toLowerCase().includes(q)
    ));
  }, [query, users]);

  async function setPlan(userId: string, plan: "free" | "pro") {
    setBusy(b => ({ ...b, [userId]: true }));
    try {
      const res = await fetch(apiUrl(`/users/${userId}/plan`, key), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan }),
      });
      if (!res.ok) { showToast("Failed to update plan", false); return; }
      const updated = await res.json();
      setUsers(prev => prev.map(u => u.id === userId ? { ...u, plan: updated.plan } : u));
      showToast(`${updated.email ?? userId} → ${plan.toUpperCase()}`);
    } finally {
      setBusy(b => ({ ...b, [userId]: false }));
    }
  }

  async function deleteUser(userId: string, email: string | null) {
    if (!confirm(`Delete user ${email ?? userId}? This also removes all their VPS connections.`)) return;
    setBusy(b => ({ ...b, [userId]: true }));
    try {
      const res = await fetch(apiUrl(`/users/${userId}`, key), { method: "DELETE" });
      if (!res.ok) { showToast("Delete failed", false); return; }
      setUsers(prev => prev.filter(u => u.id !== userId));
      showToast(`Deleted ${email ?? userId}`);
    } finally {
      setBusy(b => ({ ...b, [userId]: false }));
    }
  }

  if (!key) {
    return (
      <div className="min-h-screen bg-[#0d1117] flex items-center justify-center p-6">
        <div className="text-center">
          <ShieldCheck className="w-12 h-12 text-red-500/50 mx-auto mb-3" />
          <p className="text-white/40 text-sm">No admin key provided.</p>
          <p className="text-white/25 text-xs mt-1">Access via <code className="text-purple-400">/admin?key=YOUR_SECRET</code></p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0d1117] text-white">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-white/10 bg-[#161b22] sticky top-0 z-10">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-purple-400" />
          <span className="font-bold text-sm">Admin Dashboard</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-white/30">{users.length} user{users.length !== 1 ? "s" : ""}</span>
          <button
            onClick={fetchUsers}
            className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 transition-colors"
          >
            <RefreshCw className={cn("w-3.5 h-3.5 text-white/50", loading && "animate-spin")} />
          </button>
        </div>
      </div>

      {/* Stats bar */}
      <div className="flex gap-3 px-4 py-3 overflow-x-auto hide-scrollbar">
        {[
          { label: "Total", value: users.length, color: "text-white" },
          { label: "Pro", value: users.filter(u => u.plan === "pro").length, color: "text-purple-400" },
          { label: "Free", value: users.filter(u => u.plan === "free").length, color: "text-white/50" },
          { label: "VPS", value: users.reduce((s, u) => s + u.vpsCount, 0), color: "text-emerald-400" },
        ].map(stat => (
          <div key={stat.label} className="flex-1 min-w-[64px] bg-white/[0.03] border border-white/10 rounded-xl p-2 text-center">
            <div className={cn("text-lg font-bold leading-none", stat.color)}>{stat.value}</div>
            <div className="text-[10px] text-white/30 mt-0.5">{stat.label}</div>
          </div>
        ))}
      </div>

      {/* Search */}
      <div className="px-4 pb-2">
        <div className="flex items-center gap-2 bg-white/[0.04] border border-white/10 rounded-xl px-3 py-2">
          <Search className="w-3.5 h-3.5 text-white/30 shrink-0" />
          <input
            type="text"
            placeholder="Search by email, name or ID…"
            value={query}
            onChange={e => setQuery(e.target.value)}
            style={{ fontSize: "16px" }}
            className="bg-transparent outline-none text-sm text-white placeholder-white/25 flex-1 min-w-0"
          />
        </div>
      </div>

      {/* Error */}
      {error && (
        <div className="mx-4 mb-3 flex items-center gap-2 bg-red-500/10 border border-red-500/30 rounded-xl p-3">
          <ServerCrash className="w-4 h-4 text-red-400 shrink-0" />
          <span className="text-sm text-red-300">{error}</span>
        </div>
      )}

      {/* User list */}
      <div className="px-4 pb-6 space-y-2">
        {loading && !users.length ? (
          <div className="text-center py-16 text-white/30 text-sm">Loading…</div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-16 text-white/30 text-sm">No users found</div>
        ) : filtered.map(user => (
          <div
            key={user.id}
            className={cn(
              "p-3 rounded-2xl border transition-colors",
              user.plan === "pro"
                ? "bg-purple-950/20 border-purple-500/25"
                : "bg-white/[0.02] border-white/8"
            )}
          >
            {/* Top row */}
            <div className="flex items-start justify-between gap-2 mb-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  {user.plan === "pro" && <Crown className="w-3 h-3 text-yellow-400 shrink-0" />}
                  <span className="text-sm font-semibold truncate">{user.name ?? user.email ?? "—"}</span>
                </div>
                {user.name && (
                  <p className="text-[11px] text-white/40 truncate">{user.email}</p>
                )}
                <p className="text-[10px] text-white/20 font-mono mt-0.5 truncate">{user.id}</p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className={cn(
                  "text-[10px] font-bold px-1.5 py-0.5 rounded-full",
                  user.plan === "pro"
                    ? "bg-purple-500/20 text-purple-300 border border-purple-500/30"
                    : "bg-white/8 text-white/40 border border-white/10"
                )}>
                  {user.plan.toUpperCase()}
                </span>
                <span className="text-[10px] text-white/30">{user.vpsCount} VPS</span>
              </div>
            </div>

            {/* Action row */}
            <div className="flex items-center gap-2 mt-1">
              {user.plan !== "pro" ? (
                <button
                  onClick={() => setPlan(user.id, "pro")}
                  disabled={busy[user.id]}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-purple-500/15 border border-purple-500/30 text-purple-300 text-[11px] font-medium active:bg-purple-500/25 transition-colors disabled:opacity-50"
                >
                  <ArrowUpCircle className="w-3 h-3" /> Upgrade to Pro
                </button>
              ) : (
                <button
                  onClick={() => setPlan(user.id, "free")}
                  disabled={busy[user.id]}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/5 border border-white/15 text-white/50 text-[11px] font-medium active:bg-white/10 transition-colors disabled:opacity-50"
                >
                  <ArrowDownCircle className="w-3 h-3" /> Downgrade to Free
                </button>
              )}
              <button
                onClick={() => deleteUser(user.id, user.email)}
                disabled={busy[user.id]}
                className="ml-auto flex items-center gap-1 px-2 py-1 rounded-lg bg-red-500/10 border border-red-500/20 text-red-400 text-[11px] active:bg-red-500/20 transition-colors disabled:opacity-50"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>

            <p className="text-[10px] text-white/20 mt-2">
              Joined {new Date(user.createdAt).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" })}
            </p>
          </div>
        ))}
      </div>

      {/* Toast */}
      {toast && (
        <div className={cn(
          "fixed bottom-6 left-1/2 -translate-x-1/2 flex items-center gap-2 px-4 py-2.5 rounded-full text-sm font-medium shadow-xl border z-50 whitespace-nowrap",
          toast.ok
            ? "bg-emerald-950 border-emerald-500/40 text-emerald-300"
            : "bg-red-950 border-red-500/40 text-red-300"
        )}>
          {toast.ok ? <CheckCircle2 className="w-4 h-4" /> : <XCircle className="w-4 h-4" />}
          {toast.msg}
        </div>
      )}
    </div>
  );
}
