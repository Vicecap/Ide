import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';

export interface OpenFile {
  path: string;
  isDirty?: boolean;
  isVps?: boolean;
}

export interface VpsFile {
  path: string;
  name: string;
  isDir: boolean;
  size?: number;
}

export interface VpsProfile {
  id: string;
  name: string;
  host: string;
  port: string;
  username: string;
  password: string;
  privateKey: string;
}

export interface VpsStats {
  cpu: number;
  ramUsed: number;
  ramTotal: number;
}

export interface Pm2Process {
  id: number;
  name: string;
  status: string;
  cpu: number;
  mem: number;
  restarts: number;
  uptime: string;
}

export interface DockerContainer {
  id: string;
  name: string;
  image: string;
  status: string;
  ports: string;
}

export interface CrashEntry {
  time: string;
  unit: string;
  message: string;
}

export interface VpsAdvancedStats {
  cpu: number;
  ramUsed: number;
  ramTotal: number;
  diskUsed: string;
  diskTotal: string;
  diskPercent: number;
  pm2: Pm2Process[];
  docker: DockerContainer[];
  crashes: CrashEntry[];
  fetchedAt: number;
}

export interface VpsActionResult {
  action: string;
  target: string;
  success: boolean;
  output: string;
}

export interface WorkspaceState {
  userPlan: string;
  setUserPlan: (plan: string) => void;
  userVpsCount: number;
  setUserVpsCount: (n: number) => void;
  activeTab: 'file' | 'editor' | 'chat' | 'terminal' | 'db' | 'deploy';
  setActiveTab: (tab: WorkspaceState['activeTab']) => void;
  openFiles: OpenFile[];
  activeFilePath: string | null;
  openFile: (path: string, isVps?: boolean) => void;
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
  sidebarTab: 'explorer' | 'github' | 'vps';
  setSidebarTab: (tab: 'explorer' | 'github' | 'vps') => void;
  // AI context — current file content passed to chat
  aiFileContext: string | null;
  aiFileContextPath: string | null;
  setAiFileContext: (content: string | null, path: string | null) => void;
  // Inline AI popup in editor
  showInlineAi: boolean;
  inlineAiSelection: string | null;
  setInlineAi: (show: boolean, selection?: string | null) => void;
  // VPS state (runtime, not persisted)
  vpsConnected: boolean;
  vpsHost: string | null;
  vpsFiles: VpsFile[];
  vpsFileContents: Record<string, string>;
  vpsSendMessage: ((msg: object) => void) | null;
  vpsStats: VpsStats | null;
  setVpsConnected: (connected: boolean, host?: string | null) => void;
  setVpsFiles: (files: VpsFile[]) => void;
  setVpsFileContent: (path: string, content: string) => void;
  setVpsSendMessage: (fn: ((msg: object) => void) | null) => void;
  setVpsStats: (stats: VpsStats | null) => void;
  vpsAdvancedStats: VpsAdvancedStats | null;
  setVpsAdvancedStats: (stats: VpsAdvancedStats | null) => void;
  vpsActionResult: VpsActionResult | null;
  setVpsActionResult: (result: VpsActionResult | null) => void;
  requestVpsFile: (path: string) => void;
  saveVpsFile: (path: string, content: string) => void;
  // VPS profiles (persisted)
  vpsProfiles: VpsProfile[];
  lastVpsConfig: Omit<VpsProfile, 'id' | 'name'> | null;
  saveVpsProfile: (profile: VpsProfile) => void;
  deleteVpsProfile: (id: string) => void;
  setLastVpsConfig: (cfg: Omit<VpsProfile, 'id' | 'name'> | null) => void;
}

export const useWorkspaceStore = create<WorkspaceState>()(
  persist(
    (set, get) => ({
      userPlan: 'free',
      setUserPlan: (plan) => set({ userPlan: plan }),
      userVpsCount: 0,
      setUserVpsCount: (n) => set({ userVpsCount: n }),
      activeTab: 'editor',
      setActiveTab: (tab) => set({ activeTab: tab }),
      openFiles: [],
      activeFilePath: null,
      openFile: (path, isVps = false) => set((state) => {
        if (state.openFiles.find(f => f.path === path)) {
          return { activeFilePath: path };
        }
        return {
          openFiles: [...state.openFiles, { path, isVps }],
          activeFilePath: path,
        };
      }),
      closeFile: (path) => set((state) => {
        const nextFiles = state.openFiles.filter(f => f.path !== path);
        return {
          openFiles: nextFiles,
          activeFilePath: state.activeFilePath === path ? (nextFiles[nextFiles.length - 1]?.path ?? null) : state.activeFilePath,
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
      // VPS runtime state (not persisted)
      vpsConnected: false,
      vpsHost: null,
      vpsFiles: [],
      vpsFileContents: {},
      vpsSendMessage: null,
      vpsStats: null,
      setVpsConnected: (connected, host = null) => set({ vpsConnected: connected, vpsHost: host }),
      setVpsFiles: (files) => set({ vpsFiles: files }),
      setVpsFileContent: (path, content) => set((state) => ({
        vpsFileContents: { ...state.vpsFileContents, [path]: content }
      })),
      setVpsSendMessage: (fn) => set({ vpsSendMessage: fn }),
      setVpsStats: (stats) => set({ vpsStats: stats }),
      vpsAdvancedStats: null,
      setVpsAdvancedStats: (stats) => set({ vpsAdvancedStats: stats }),
      vpsActionResult: null,
      setVpsActionResult: (result) => set({ vpsActionResult: result }),
      requestVpsFile: (path) => {
        const { vpsSendMessage } = get();
        vpsSendMessage?.({ type: 'vps_read_file', path });
      },
      saveVpsFile: (path, content) => {
        const { vpsSendMessage } = get();
        vpsSendMessage?.({ type: 'vps_write_file', path, content });
      },
      // VPS profiles (persisted)
      vpsProfiles: [],
      lastVpsConfig: null,
      saveVpsProfile: (profile) => set((state) => {
        const exists = state.vpsProfiles.find(p => p.id === profile.id);
        return {
          vpsProfiles: exists
            ? state.vpsProfiles.map(p => p.id === profile.id ? profile : p)
            : [...state.vpsProfiles, profile],
        };
      }),
      deleteVpsProfile: (id) => set((state) => ({
        vpsProfiles: state.vpsProfiles.filter(p => p.id !== id),
      })),
      setLastVpsConfig: (cfg) => set({ lastVpsConfig: cfg }),
    }),
    {
      name: 'codehub-workspace',
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        openFiles: state.openFiles.map(f => ({ path: f.path, isVps: f.isVps })),
        activeFilePath: state.activeFilePath,
        activeTab: state.activeTab,
        bottomPanelTab: state.bottomPanelTab,
        selectedModel: state.selectedModel,
        activeChatSessionId: state.activeChatSessionId,
        sidebarTab: state.sidebarTab,
        isSidebarOpen: state.isSidebarOpen,
        isBottomPanelOpen: state.isBottomPanelOpen,
        vpsProfiles: state.vpsProfiles,
        lastVpsConfig: state.lastVpsConfig,
      }),
    }
  )
);
