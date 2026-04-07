import React, { useEffect, useCallback, Suspense, lazy } from "react";
import { TopBar } from "@/components/layout/TopBar";
import { Sidebar } from "@/components/layout/Sidebar";
import { EditorArea } from "@/components/editor/EditorArea";
import { BottomPanel } from "@/components/panels/BottomPanel";

const ChatPanel = lazy(() => import("@/components/panels/ChatPanel").then(m => ({ default: m.ChatPanel })));
const DatabasePanel = lazy(() => import("@/components/panels/DatabasePanel").then(m => ({ default: m.DatabasePanel })));
const DeployPanel = lazy(() => import("@/components/panels/DeployPanel").then(m => ({ default: m.DeployPanel })));
const TerminalPanel = lazy(() => import("@/components/panels/TerminalPanel").then(m => ({ default: m.TerminalPanel })));

function PanelLoader() {
  return (
    <div className="flex-1 flex items-center justify-center">
      <div className="w-5 h-5 border-2 border-primary border-t-transparent rounded-full animate-spin" />
    </div>
  );
}
import { useWorkspaceStore } from "@/store/workspace";
import {
  MessageSquare,
  Database,
  Play,
  FolderTree,
  Code2,
  Terminal,
} from "lucide-react";

export default function Workspace() {
  const { activeTab, setActiveTab, setGithubConnected, setBottomPanelTab } = useWorkspaceStore();

  // Push a history entry on every tab change so Android "Back" returns to previous tab
  const navigateTab = useCallback((tab: string, panelTab?: string) => {
    window.history.pushState({ tab, panelTab }, "", window.location.pathname);
    setActiveTab(tab);
    if (panelTab) setBottomPanelTab(panelTab);
  }, [setActiveTab, setBottomPanelTab]);

  useEffect(() => {
    // Seed the initial history entry so the very first back goes to the current tab
    window.history.replaceState({ tab: activeTab }, "", window.location.pathname);

    const onPop = (e: PopStateEvent) => {
      const tab = e.state?.tab;
      if (tab) setActiveTab(tab);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Check GitHub connection status on startup
  useEffect(() => {
    fetch("/api/github/status")
      .then((r) => r.json())
      .then((d: { connected: boolean }) => setGithubConnected(d.connected))
      .catch(() => {});
  }, [setGithubConnected]);

  return (
    <div className="flex flex-col h-screen h-[100dvh] overflow-hidden bg-background text-foreground">
      <TopBar />

      {/* ─── Desktop layout ─── */}
      <div className="hidden md:flex flex-1 overflow-hidden min-h-0">
        <Sidebar />
        <div className="flex-1 flex flex-col min-w-0 min-h-0">
          <EditorArea />
          <BottomPanel />
        </div>
      </div>

      {/* ─── Mobile layout ─── */}
      <div className="md:hidden flex-1 flex flex-col min-h-0 overflow-hidden">
        {/* Mobile panels - each fills the available space */}
        <div className="flex-1 min-h-0 overflow-hidden relative">
          {/* File / Sidebar — unmount when hidden (no persistent state needed) */}
          {activeTab === "file" && <Sidebar />}

          {/* Editor — unmount when hidden */}
          {activeTab === "editor" && (
            <div className="h-full flex flex-col min-h-0">
              <EditorArea />
            </div>
          )}

          {/* Chat — ALWAYS mounted so session state + scroll position survive tab switches */}
          <div className={`h-full flex flex-col${activeTab === "chat" ? "" : " hidden"}`}>
            <Suspense fallback={<PanelLoader />}>
              <ChatPanel />
            </Suspense>
          </div>

          {/* Terminal — ALWAYS mounted so SSH/WebSocket connection survives tab switches */}
          <div className={`h-full flex flex-col${activeTab === "terminal" ? "" : " hidden"}`}>
            <Suspense fallback={<PanelLoader />}>
              <TerminalPanel />
            </Suspense>
          </div>

          {/* DB / Deploy — unmount when hidden (stateless enough) */}
          {activeTab === "db" && (
            <div className="h-full flex flex-col">
              <Suspense fallback={<PanelLoader />}>
                <DatabasePanel />
              </Suspense>
            </div>
          )}
          {activeTab === "deploy" && (
            <div className="h-full flex flex-col">
              <Suspense fallback={<PanelLoader />}>
                <DeployPanel />
              </Suspense>
            </div>
          )}
        </div>

        {/* Mobile Bottom Nav */}
        <div
          className="h-16 border-t border-border flex items-center justify-around bg-card shrink-0 z-50"
          style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
        >
          <MobileNavBtn icon={FolderTree} label="Files" isActive={activeTab === "file"} onClick={() => navigateTab("file")} />
          <MobileNavBtn icon={Code2} label="Editor" isActive={activeTab === "editor"} onClick={() => navigateTab("editor")} />
          <MobileNavBtn icon={MessageSquare} label="AI" isActive={activeTab === "chat"} onClick={() => navigateTab("chat", "chat")} />
          <MobileNavBtn icon={Terminal} label="Terminal" isActive={activeTab === "terminal"} onClick={() => navigateTab("terminal", "terminal")} />
          <MobileNavBtn icon={Database} label="DB" isActive={activeTab === "db"} onClick={() => navigateTab("db", "db")} />
          <MobileNavBtn icon={Play} label="Deploy" isActive={activeTab === "deploy"} onClick={() => navigateTab("deploy", "deploy")} />
        </div>
      </div>
    </div>
  );
}

function MobileNavBtn({
  icon: Icon,
  label,
  isActive,
  onClick,
}: {
  icon: React.ElementType;
  label: string;
  isActive: boolean;
  onClick: () => void;
}) {
  return (
    <button
      className={`flex flex-col items-center justify-center flex-1 h-full gap-1 transition-colors active:scale-95 touch-manipulation ${
        isActive ? "text-primary" : "text-muted-foreground"
      }`}
      onClick={onClick}
    >
      <div
        className={`p-1.5 rounded-lg transition-colors ${
          isActive ? "bg-primary/10" : ""
        }`}
      >
        <Icon className="w-5 h-5" />
      </div>
      <span className="text-[10px] font-medium leading-none">{label}</span>
    </button>
  );
}
