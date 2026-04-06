import React, { useState } from "react";
import { useWorkspaceStore } from "@/store/workspace";
import { ChatPanel } from "./ChatPanel";
import { DatabasePanel } from "./DatabasePanel";
import { DeployPanel } from "./DeployPanel";
import { MessageSquare, Database, Terminal, Play, X, ChevronDown, ChevronUp } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";

export function BottomPanel() {
  const { bottomPanelTab, setBottomPanelTab, isBottomPanelOpen, setBottomPanelOpen } = useWorkspaceStore();

  const tabs = [
    { id: 'chat', label: 'AI Chat', icon: MessageSquare },
    { id: 'db', label: 'Database', icon: Database },
    { id: 'terminal', label: 'Terminal', icon: Terminal },
    { id: 'deploy', label: 'Deploy', icon: Play },
  ] as const;

  return (
    <div className="flex flex-col border-t border-border bg-card transition-all duration-300 ease-in-out" style={{ height: isBottomPanelOpen ? '320px' : '36px' }}>
      <div className="h-9 border-b border-border flex items-center justify-between px-2 shrink-0 bg-muted/30">
        <div className="flex items-center h-full">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = bottomPanelTab === tab.id;
            return (
              <button
                key={tab.id}
                className={`flex items-center gap-1.5 h-full px-3 text-xs font-medium uppercase tracking-wider transition-colors relative
                  ${isActive ? 'text-primary' : 'text-muted-foreground hover:text-foreground'}
                `}
                onClick={() => {
                  setBottomPanelTab(tab.id);
                  if (!isBottomPanelOpen) setBottomPanelOpen(true);
                }}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
                {isActive && (
                  <motion.div 
                    layoutId="active-bottom-tab" 
                    className="absolute bottom-0 left-0 right-0 h-0.5 bg-primary" 
                  />
                )}
              </button>
            );
          })}
        </div>
        <div className="flex items-center gap-1">
          <button 
            className="p-1.5 text-muted-foreground hover:text-foreground rounded-md hover:bg-accent transition-colors"
            onClick={() => setBottomPanelOpen(!isBottomPanelOpen)}
          >
            {isBottomPanelOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
          </button>
          {isBottomPanelOpen && (
            <button 
              className="p-1.5 text-muted-foreground hover:text-foreground rounded-md hover:bg-accent transition-colors"
              onClick={() => setBottomPanelOpen(false)}
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
      
      <AnimatePresence>
        {isBottomPanelOpen && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="flex-1 overflow-hidden min-h-0 relative bg-background"
          >
            {bottomPanelTab === 'chat' && <ChatPanel />}
            {bottomPanelTab === 'db' && <DatabasePanel />}
            {bottomPanelTab === 'terminal' && (
              <div className="p-4 font-mono text-sm text-muted-foreground">
                <div className="text-primary/70">$ codehub start</div>
                <div>Starting development server...</div>
                <div className="text-green-500">Ready on http://localhost:5173</div>
              </div>
            )}
            {bottomPanelTab === 'deploy' && <DeployPanel />}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
