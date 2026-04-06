import React, { useEffect } from "react";
import { TopBar } from "@/components/layout/TopBar";
import { Sidebar } from "@/components/layout/Sidebar";
import { EditorArea } from "@/components/editor/EditorArea";
import { BottomPanel } from "@/components/panels/BottomPanel";
import { useWorkspaceStore } from "@/store/workspace";
import { MessageSquare, Database, FileCode2, Play } from "lucide-react";

export default function Workspace() {
  const { activeTab, setActiveTab, setGithubConnected } = useWorkspaceStore();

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
      
      <div className="flex-1 flex overflow-hidden min-h-0 relative">
        {/* Desktop Sidebar */}
        <div className="hidden md:block h-full">
          <Sidebar />
        </div>

        {/* Main Area */}
        <div className={`flex-1 flex flex-col min-w-0 transition-all ${activeTab !== 'editor' && activeTab !== 'file' ? 'hidden md:flex' : 'flex'}`}>
          <div className="flex-1 flex flex-col min-h-0">
             {/* Mobile active view */}
             <div className="md:hidden flex-1 overflow-hidden">
                {activeTab === 'file' && <Sidebar />}
                {activeTab === 'editor' && <EditorArea />}
                {activeTab === 'chat' && <div className="h-full"><BottomPanel /></div>}
             </div>
             
             {/* Desktop view */}
             <div className="hidden md:flex flex-1 flex-col min-h-0">
               <EditorArea />
               <BottomPanel />
             </div>
          </div>
        </div>
      </div>

      {/* Mobile Bottom Nav */}
      <div className="h-14 border-t border-border flex items-center justify-around px-2 md:hidden shrink-0 bg-card z-50 pb-safe">
        <NavButton icon={FileCode2} label="Files" isActive={activeTab === 'file'} onClick={() => setActiveTab('file')} />
        <NavButton icon={FileCode2} label="Editor" isActive={activeTab === 'editor'} onClick={() => setActiveTab('editor')} />
        <NavButton icon={MessageSquare} label="Chat" isActive={activeTab === 'chat'} onClick={() => { setActiveTab('chat'); useWorkspaceStore.getState().setBottomPanelTab('chat'); }} />
        <NavButton icon={Database} label="DB" isActive={activeTab === 'db'} onClick={() => { setActiveTab('chat'); useWorkspaceStore.getState().setBottomPanelTab('db'); }} />
        <NavButton icon={Play} label="Deploy" isActive={activeTab === 'deploy'} onClick={() => { setActiveTab('chat'); useWorkspaceStore.getState().setBottomPanelTab('deploy'); }} />
      </div>
    </div>
  );
}

function NavButton({ icon: Icon, label, isActive, onClick }: { icon: any, label: string, isActive: boolean, onClick: () => void }) {
  return (
    <button 
      className={`flex flex-col items-center justify-center w-16 h-full gap-1 transition-colors ${isActive ? 'text-primary' : 'text-muted-foreground hover:text-foreground'}`}
      onClick={onClick}
    >
      <Icon className="w-5 h-5" />
      <span className="text-[10px] font-medium">{label}</span>
    </button>
  );
}
