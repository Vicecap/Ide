import { create } from 'zustand';

export interface OpenFile {
  path: string;
  isDirty?: boolean;
}

export interface WorkspaceState {
  activeTab: 'file' | 'editor' | 'chat' | 'terminal' | 'db' | 'deploy';
  setActiveTab: (tab: WorkspaceState['activeTab']) => void;
  openFiles: OpenFile[];
  activeFilePath: string | null;
  openFile: (path: string) => void;
  closeFile: (path: string) => void;
  setFileDirty: (path: string, isDirty: boolean) => void;
  bottomPanelTab: 'chat' | 'db' | 'terminal' | 'deploy';
  setBottomPanelTab: (tab: WorkspaceState['bottomPanelTab']) => void;
  isSidebarOpen: boolean;
  setSidebarOpen: (open: boolean) => void;
  isBottomPanelOpen: boolean;
  setBottomPanelOpen: (open: boolean) => void;
  selectedModel: string;
  setSelectedModel: (model: string) => void;
  activeChatSessionId: string | null;
  setActiveChatSessionId: (id: string | null) => void;
  // GitHub state
  githubConnected: boolean;
  setGithubConnected: (v: boolean) => void;
  sidebarTab: 'explorer' | 'github';
  setSidebarTab: (tab: 'explorer' | 'github') => void;
  // AI context — current file content passed to chat
  aiFileContext: string | null;
  aiFileContextPath: string | null;
  setAiFileContext: (content: string | null, path: string | null) => void;
  // Inline AI popup in editor
  showInlineAi: boolean;
  inlineAiSelection: string | null;
  setInlineAi: (show: boolean, selection?: string | null) => void;
}

export const useWorkspaceStore = create<WorkspaceState>((set) => ({
  activeTab: 'editor',
  setActiveTab: (tab) => set({ activeTab: tab }),
  openFiles: [],
  activeFilePath: null,
  openFile: (path) => set((state) => {
    if (state.openFiles.find(f => f.path === path)) {
      return { activeFilePath: path };
    }
    return {
      openFiles: [...state.openFiles, { path }],
      activeFilePath: path,
    };
  }),
  closeFile: (path) => set((state) => {
    const nextFiles = state.openFiles.filter(f => f.path !== path);
    return {
      openFiles: nextFiles,
      activeFilePath: state.activeFilePath === path ? (nextFiles[0]?.path || null) : state.activeFilePath,
    };
  }),
  setFileDirty: (path, isDirty) => set((state) => ({
    openFiles: state.openFiles.map(f => f.path === path ? { ...f, isDirty } : f)
  })),
  bottomPanelTab: 'chat',
  setBottomPanelTab: (tab) => set({ bottomPanelTab: tab }),
  isSidebarOpen: true,
  setSidebarOpen: (open) => set({ isSidebarOpen: open }),
  isBottomPanelOpen: true,
  setBottomPanelOpen: (open) => set({ isBottomPanelOpen: open }),
  selectedModel: '',
  setSelectedModel: (model) => set({ selectedModel: model }),
  activeChatSessionId: null,
  setActiveChatSessionId: (id) => set({ activeChatSessionId: id }),
  githubConnected: false,
  setGithubConnected: (v) => set({ githubConnected: v }),
  sidebarTab: 'explorer',
  setSidebarTab: (tab) => set({ sidebarTab: tab }),
  aiFileContext: null,
  aiFileContextPath: null,
  setAiFileContext: (content, path) => set({ aiFileContext: content, aiFileContextPath: path }),
  showInlineAi: false,
  inlineAiSelection: null,
  setInlineAi: (show, selection = null) => set({ showInlineAi: show, inlineAiSelection: selection }),
}));
