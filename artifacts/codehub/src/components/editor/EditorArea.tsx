import React, { useEffect, useRef, useState, useCallback } from "react";
import Editor from "@monaco-editor/react";
import { useWorkspaceStore } from "@/store/workspace";
import { useGetFileContent, useSaveFileContent, getGetFileContentQueryKey, getListFilesQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { X, Save, Circle, Sparkles, Copy, CheckCheck, WrapText, Server, Eye, ExternalLink, Play, Loader2, Globe, FilePlus2, RefreshCcw, Check } from "lucide-react";
import { buildSrcdoc, PREVIEWABLE, langFromPath } from "@/lib/buildSrcdoc";
import { useTheme } from "@/App";
import { Button } from "@/components/ui/button";
import { AiDropdown } from "@/components/AiDropdown";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";

function getLanguage(path: string | null): string {
  if (!path) return "plaintext";
  if (path.endsWith(".ts") || path.endsWith(".tsx")) return "typescript";
  if (path.endsWith(".js") || path.endsWith(".jsx")) return "javascript";
  if (path.endsWith(".py")) return "python";
  if (path.endsWith(".json")) return "json";
  if (path.endsWith(".css") || path.endsWith(".scss")) return "css";
  if (path.endsWith(".html")) return "html";
  if (path.endsWith(".md")) return "markdown";
  if (path.endsWith(".sql")) return "sql";
  if (path.endsWith(".yaml") || path.endsWith(".yml")) return "yaml";
  if (path.endsWith(".rs")) return "rust";
  if (path.endsWith(".go")) return "go";
  if (path.endsWith(".sh") || path.endsWith(".bash")) return "shell";
  if (path.endsWith(".xml")) return "xml";
  return "plaintext";
}

// ── Word-level suggestion helpers ──────────────────────────────────────────
interface Suggestion { label: string; value: string; color?: string; }

function toCamelCase(s: string) { return s.replace(/[-_\s]+(.)/g, (_, c: string) => c.toUpperCase()).replace(/^(.)/, (c: string) => c.toLowerCase()); }
function toSnakeCase(s: string) { return s.replace(/([A-Z])/g, '_$1').replace(/[-\s]+/g, '_').toLowerCase().replace(/^_/, ''); }
function toPascalCase(s: string) { const c = toCamelCase(s); return c.charAt(0).toUpperCase() + c.slice(1); }
function toKebabCase(s: string) { return toSnakeCase(s).replace(/_/g, '-'); }

// Named CSS colors with hex values (curated set)
const CSS_NAMED_COLORS: [string, string][] = [
  ["red","#ff0000"],["crimson","#dc143c"],["firebrick","#b22222"],["darkred","#8b0000"],
  ["pink","#ffc0cb"],["hotpink","#ff69b4"],["deeppink","#ff1493"],["palevioletred","#db7093"],
  ["orange","#ffa500"],["darkorange","#ff8c00"],["tomato","#ff6347"],["coral","#ff7f50"],["salmon","#fa8072"],
  ["yellow","#ffff00"],["gold","#ffd700"],["khaki","#f0e68c"],["lemonchiffon","#fffacd"],
  ["green","#008000"],["lime","#00ff00"],["limegreen","#32cd32"],["seagreen","#2e8b57"],["teal","#008080"],
  ["forestgreen","#228b22"],["darkgreen","#006400"],["mediumaquamarine","#66cdaa"],["aquamarine","#7fffd4"],
  ["blue","#0000ff"],["navy","#000080"],["royalblue","#4169e1"],["steelblue","#4682b4"],["dodgerblue","#1e90ff"],
  ["deepskyblue","#00bfff"],["cornflowerblue","#6495ed"],["cadetblue","#5f9ea0"],["lightblue","#add8e6"],
  ["cyan","#00ffff"],["aqua","#00ffff"],["turquoise","#40e0d0"],["mediumturquoise","#48d1cc"],
  ["purple","#800080"],["violet","#ee82ee"],["orchid","#da70d6"],["plum","#dda0dd"],["magenta","#ff00ff"],
  ["fuchsia","#ff00ff"],["indigo","#4b0082"],["darkorchid","#9932cc"],["darkviolet","#9400d3"],
  ["white","#ffffff"],["snow","#fffafa"],["ivory","#fffff0"],["beige","#f5f5dc"],["floralwhite","#fffaf0"],
  ["gray","#808080"],["grey","#808080"],["silver","#c0c0c0"],["darkgray","#a9a9a9"],["lightgray","#d3d3d3"],
  ["gainsboro","#dcdcdc"],["whitesmoke","#f5f5f5"],["dimgray","#696969"],
  ["black","#000000"],["charcoal","#36454f"],["darkslategray","#2f4f4f"],
  ["brown","#a52a2a"],["sienna","#a0522d"],["saddlebrown","#8b4513"],["chocolate","#d2691e"],["peru","#cd853f"],
  ["tan","#d2b48c"],["burlywood","#deb887"],["wheat","#f5deb3"],["moccasin","#ffe4b5"],["bisque","#ffe4c4"],
  ["transparent","transparent"],
];

// CSS property → allowed values map
const CSS_PROP_VALUES: Record<string, string[]> = {
  display: ["flex","grid","block","inline","inline-block","inline-flex","inline-grid","none","contents","table","table-cell","table-row","list-item","flow-root"],
  position: ["relative","absolute","fixed","sticky","static"],
  overflow: ["hidden","auto","scroll","visible","clip"],
  "overflow-x": ["hidden","auto","scroll","visible","clip"],
  "overflow-y": ["hidden","auto","scroll","visible","clip"],
  "flex-direction": ["row","column","row-reverse","column-reverse"],
  "flex-wrap": ["nowrap","wrap","wrap-reverse"],
  "justify-content": ["flex-start","flex-end","center","space-between","space-around","space-evenly","start","end","stretch"],
  "align-items": ["flex-start","flex-end","center","stretch","baseline","start","end","self-start","self-end"],
  "align-self": ["auto","flex-start","flex-end","center","stretch","baseline"],
  "text-align": ["left","right","center","justify","start","end"],
  "font-weight": ["100","200","300","400","500","600","700","800","900","bold","bolder","lighter","normal"],
  "font-style": ["normal","italic","oblique"],
  "text-decoration": ["none","underline","overline","line-through","dashed","dotted"],
  "text-transform": ["none","uppercase","lowercase","capitalize"],
  "white-space": ["normal","nowrap","pre","pre-wrap","pre-line","break-spaces"],
  visibility: ["visible","hidden","collapse"],
  cursor: ["pointer","default","text","move","grab","grabbing","not-allowed","crosshair","wait","help","zoom-in","zoom-out","col-resize","row-resize","ew-resize","ns-resize","none"],
  "border-style": ["solid","dashed","dotted","none","double","groove","ridge","inset","outset"],
  "box-sizing": ["border-box","content-box"],
  "background-repeat": ["no-repeat","repeat","repeat-x","repeat-y","round","space"],
  "background-size": ["cover","contain","auto"],
  "background-position": ["center","top","bottom","left","right","top left","top right","bottom left","bottom right"],
  "object-fit": ["fill","contain","cover","none","scale-down"],
  "object-position": ["center","top","bottom","left","right"],
  "pointer-events": ["none","auto","all"],
  "user-select": ["none","auto","text","all"],
  resize: ["none","both","horizontal","vertical"],
  float: ["left","right","none","inline-start","inline-end"],
  clear: ["none","left","right","both"],
  "list-style": ["none","disc","circle","square","decimal","lower-alpha","upper-alpha","lower-roman","upper-roman"],
  "vertical-align": ["baseline","top","middle","bottom","text-top","text-bottom","sub","super"],
  "word-break": ["normal","break-all","keep-all","break-word"],
  "overflow-wrap": ["normal","break-word","anywhere"],
  appearance: ["none","auto"],
  direction: ["ltr","rtl"],
  "writing-mode": ["horizontal-tb","vertical-rl","vertical-lr"],
};

const COLOR_PROPS = new Set(["color","background","background-color","border-color","border-top-color","border-right-color","border-bottom-color","border-left-color","outline-color","text-decoration-color","fill","stroke","caret-color","column-rule-color","accent-color","stop-color","flood-color","lighting-color"]);

// Common HTML tags for autocomplete
const HTML_TAGS = ["div","span","p","a","button","input","form","section","article","header","footer","nav","main","aside","ul","ol","li","table","thead","tbody","tr","td","th","img","video","audio","canvas","svg","path","h1","h2","h3","h4","h5","h6","label","select","option","textarea","pre","code","blockquote","figure","figcaption","dialog","details","summary","iframe","script","style","link","meta","head","body","html","br","hr","strong","em","i","b","u","small","sup","sub","mark","abbr","cite","q","del","ins","time","address","data","dl","dt","dd","fieldset","legend","progress","meter","output"];

function computeContextSuggestions(word: string, language: string, lineText: string): Suggestion[] {
  if (word.length < 2) return [];

  const wl = word.toLowerCase();

  // ── CSS context ─────────────────────────────────────────────────────────
  if (language === "css" || language === "scss" || language === "less") {
    // Match "property: value" on the line
    const propMatch = lineText.match(/^\s*([\w-]+)\s*:/);
    if (propMatch) {
      const prop = propMatch[1].toLowerCase();

      // Color property → suggest matching named colors
      if (COLOR_PROPS.has(prop)) {
        const matches = CSS_NAMED_COLORS
          .filter(([name]) => name.startsWith(wl) && name !== wl)
          .slice(0, 7);
        if (matches.length) return matches.map(([name, hex]) => ({ label: name, value: name, color: hex }));
        // Also suggest if the word IS a hex fragment or matches hex colors
        const hexMatches = CSS_NAMED_COLORS.filter(([name]) => name.includes(wl)).slice(0, 6);
        if (hexMatches.length) return hexMatches.map(([name, hex]) => ({ label: name, value: name, color: hex }));
      }

      // Property has known value set
      if (CSS_PROP_VALUES[prop]) {
        const vals = CSS_PROP_VALUES[prop].filter(v => v.startsWith(wl) && v !== wl);
        if (vals.length) return vals.slice(0, 7).map(v => ({ label: v, value: v }));
        // fall through to show all values if word doesn't match prefix
        const allVals = CSS_PROP_VALUES[prop].filter(v => v !== word);
        if (allVals.length) return allVals.slice(0, 6).map(v => ({ label: v, value: v }));
      }
    }

    // Hex color → suggest lighter/darker versions
    if (/^#[0-9a-fA-F]{3,6}$/.test(word)) {
      const hex = word.replace('#', '');
      const r = parseInt(hex.length === 3 ? hex[0]+hex[0] : hex.slice(0,2), 16);
      const g = parseInt(hex.length === 3 ? hex[1]+hex[1] : hex.slice(2,4), 16);
      const b = parseInt(hex.length === 3 ? hex[2]+hex[2] : hex.slice(4,6), 16);
      const toHex = (v: number) => Math.min(255,Math.max(0,v)).toString(16).padStart(2,'0');
      const lighter = `#${toHex(r+40)}${toHex(g+40)}${toHex(b+40)}`;
      const darker  = `#${toHex(r-40)}${toHex(g-40)}${toHex(b-40)}`;
      const muted   = `#${toHex(Math.round((r+128)/2))}${toHex(Math.round((g+128)/2))}${toHex(Math.round((b+128)/2))}`;
      const opaque  = `${word}80`;
      return [
        { label: "lighter", value: lighter, color: lighter },
        { label: "darker",  value: darker,  color: darker  },
        { label: "muted",   value: muted,   color: muted   },
        { label: "50% α",   value: opaque,  color: word    },
      ];
    }

    // Partial color name anywhere in CSS
    const colorMatch = CSS_NAMED_COLORS.filter(([n]) => n.startsWith(wl) && n !== wl).slice(0, 6);
    if (colorMatch.length >= 2) return colorMatch.map(([n, h]) => ({ label: n, value: n, color: h }));
  }

  // ── HTML context ─────────────────────────────────────────────────────────
  if (language === "html" || language === "xml") {
    const tagMatches = HTML_TAGS.filter(t => t.startsWith(wl) && t !== wl).slice(0, 7);
    if (tagMatches.length >= 2) return tagMatches.map(t => ({ label: `<${t}>`, value: t }));
  }

  // ── JS/TS context ────────────────────────────────────────────────────────
  if (language === "javascript" || language === "typescript") {
    const jsMap: Record<string, Suggestion[]> = {
      console: [
        { label: ".log()", value: "console.log()" },
        { label: ".warn()", value: "console.warn()" },
        { label: ".error()", value: "console.error()" },
        { label: ".table()", value: "console.table()" },
        { label: ".time()", value: "console.time()" },
      ],
      fetch: [
        { label: "fetch(url)", value: "fetch(url)" },
        { label: "fetch+json", value: "fetch(url).then(r => r.json())" },
        { label: "async fetch", value: "const res = await fetch(url);\nconst data = await res.json();" },
      ],
      map: [{ label: ".map(x=>)", value: ".map((x) => x)" }],
      filter: [{ label: ".filter(x=>)", value: ".filter((x) => x)" }],
      reduce: [{ label: ".reduce(acc,x)", value: ".reduce((acc, x) => acc, [])" }],
      promise: [
        { label: "Promise.all", value: "Promise.all([])" },
        { label: "Promise.resolve", value: "Promise.resolve()" },
        { label: "new Promise", value: "new Promise((resolve, reject) => {})" },
      ],
      usestate: [{ label: "useState()", value: "const [state, setState] = useState()" }],
      useeffect: [{ label: "useEffect()", value: "useEffect(() => {}, [])" }],
      usecallback: [{ label: "useCallback()", value: "useCallback(() => {}, [])" }],
      usememo: [{ label: "useMemo()", value: "useMemo(() => {}, [])" }],
      useref: [{ label: "useRef()", value: "useRef(null)" }],
    };
    const hit = jsMap[wl];
    if (hit) return hit.slice(0, 5);
  }

  // ── Generic identifier transforms ─────────────────────────────────────────
  const sugs: Suggestion[] = [];
  const upper = word.toUpperCase();
  const lower = word.toLowerCase();
  const cap   = word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
  const camel = toCamelCase(word);
  const snake = toSnakeCase(word);
  const pascal = toPascalCase(word);
  const kebab = toKebabCase(word);

  const isIdentifier = /^[a-zA-Z_][a-zA-Z0-9_-]*$/.test(word);
  const hasMixedCase = /[A-Z]/.test(word) && /[a-z]/.test(word);
  const hasSeparator = /-|_/.test(word);

  if (isIdentifier && (hasMixedCase || hasSeparator)) {
    if (camel  !== word) sugs.push({ label: 'camelCase',  value: camel });
    if (snake  !== word) sugs.push({ label: 'snake_case', value: snake });
    if (pascal !== word) sugs.push({ label: 'PascalCase', value: pascal });
    if (kebab  !== word) sugs.push({ label: 'kebab-case', value: kebab });
    if (upper  !== word) sugs.push({ label: 'UPPER',      value: upper });
  } else {
    if (upper !== word) sugs.push({ label: 'UPPER', value: upper });
    if (lower !== word) sugs.push({ label: 'lower', value: lower });
    if (cap !== word && cap !== upper) sugs.push({ label: 'Capitalize', value: cap });
    if (isIdentifier && word.length > 3) {
      if (camel  !== word && camel  !== lower) sugs.push({ label: 'camelCase',  value: camel  });
      if (pascal !== word && pascal !== cap)   sugs.push({ label: 'PascalCase', value: pascal });
    }
  }
  return sugs.slice(0, 5);
}

interface WordPopup {
  word: string;
  x: number;
  y: number;
  startLine: number; startCol: number; endLine: number; endCol: number;
  suggestions: Suggestion[];
}

export function EditorArea() {
  const { openFiles, activeFilePath, closeFile, openFile, setFileDirty, setAiFileContext, vpsFileContents, saveVpsFile } = useWorkspaceStore();
  const { theme } = useTheme();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const editorRef = useRef<unknown>(null);
  const monacoRef = useRef<unknown>(null);
  const monacoContainerRef = useRef<HTMLDivElement>(null);
  const [wordWrap, setWordWrap] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showPreviewDialog, setShowPreviewDialog] = useState(false);
  const [previewDialogTab, setPreviewDialogTab] = useState<"project" | "api" | "url">("project");
  const [previewUrl, setPreviewUrl] = useState("");
  // Live embedded browser
  const [livePreviewUrl, setLivePreviewUrl] = useState<string>(() => {
    try { return localStorage.getItem("codehub_preview_url") || window.location.origin + "/"; }
    catch { return "/"; }
  });
  const [iframeReloadKey, setIframeReloadKey] = useState(0);
  const [previewInteractive, setPreviewInteractive] = useState(false);
  const [liveBrowserInteractive, setLiveBrowserInteractive] = useState(false);
  const [apiMethod, setApiMethod] = useState("GET");
  const [apiPath, setApiPath] = useState("/api/");
  const [apiHeaders, setApiHeaders] = useState('{"Content-Type": "application/json"}');
  const [apiBody, setApiBody] = useState("");
  const [apiResponse, setApiResponse] = useState<{ status: number; body: string; time: number } | null>(null);
  const [apiLoading, setApiLoading] = useState(false);
  const [wordPopup, setWordPopup] = useState<WordPopup | null>(null);

  const fileLang = langFromPath(activeFilePath);
  const canPreviewFile = PREVIEWABLE.has(fileLang);
  const [srcdocKey, setSrcdocKey] = useState(0);
  const [previewCopied, setPreviewCopied] = useState(false);

  const handlePreview = () => {
    setShowPreviewDialog(true);
    setPreviewDialogTab(canPreviewFile ? "project" : "api");
  };

  const handleRunApi = useCallback(async () => {
    setApiLoading(true);
    setApiResponse(null);
    const t0 = Date.now();
    try {
      let headers: Record<string, string> = {};
      try { headers = JSON.parse(apiHeaders); } catch { /* skip bad headers */ }
      const opts: RequestInit = { method: apiMethod, headers };
      if (apiMethod !== "GET" && apiMethod !== "HEAD" && apiBody.trim()) {
        opts.body = apiBody;
      }
      const res = await fetch(apiPath, opts);
      const body = await res.text();
      setApiResponse({ status: res.status, body, time: Date.now() - t0 });
    } catch (err) {
      setApiResponse({ status: 0, body: String(err), time: Date.now() - t0 });
    } finally {
      setApiLoading(false);
    }
  }, [apiMethod, apiPath, apiHeaders, apiBody]);

  const activeFileObj = openFiles.find(f => f.path === activeFilePath);
  const isVpsFile = activeFileObj?.isVps === true;

  const { data: fileData, isLoading } = useGetFileContent(
    { path: activeFilePath || "" },
    { query: { enabled: !!activeFilePath && !isVpsFile, queryKey: getGetFileContentQueryKey({ path: activeFilePath || "" }) } }
  );

  const { mutate: saveFile, isPending: isSaving } = useSaveFileContent();
  const [localContent, setLocalContent] = useState("");
  const [isSavingCopy, setIsSavingCopy] = useState(false);
  const initializedForPath = useRef<string | null>(null);

  const handleSaveCopy = useCallback(async () => {
    if (!activeFilePath) return;
    setIsSavingCopy(true);
    const lastDot = activeFilePath.lastIndexOf(".");
    const lastSlash = activeFilePath.lastIndexOf("/");
    const modifiedPath = lastDot > lastSlash
      ? activeFilePath.slice(0, lastDot) + ".modified" + activeFilePath.slice(lastDot)
      : activeFilePath + ".modified";
    try {
      // Try to create first; if file already exists, overwrite via PUT
      let res = await fetch("/api/files", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path: modifiedPath, content: localContent }),
      });
      if (!res.ok) {
        // File likely already exists — update content instead
        res = await fetch("/api/files/content", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ path: modifiedPath, content: localContent }),
        });
      }
      if (res.ok) {
        queryClient.invalidateQueries({ queryKey: getListFilesQueryKey() });
        toast({ title: "Modified copy saved", description: modifiedPath.split("/").pop() });
      } else {
        toast({ title: "Save failed", description: await res.text(), variant: "destructive" });
      }
    } catch (err) {
      toast({ title: "Save failed", description: String(err), variant: "destructive" });
    } finally {
      setIsSavingCopy(false);
    }
  }, [activeFilePath, localContent, queryClient, toast]);

  // For regular files — load from API
  useEffect(() => {
    if (!isVpsFile && fileData && activeFilePath && initializedForPath.current !== activeFilePath) {
      initializedForPath.current = activeFilePath;
      setLocalContent(fileData.content);
      setFileDirty(activeFilePath, false);
      setAiFileContext(fileData.content, activeFilePath);
    }
  }, [fileData, activeFilePath, setFileDirty, setAiFileContext, isVpsFile]);

  // For VPS files — load from store when content arrives
  useEffect(() => {
    if (isVpsFile && activeFilePath && vpsFileContents[activeFilePath] !== undefined) {
      if (initializedForPath.current !== activeFilePath) {
        initializedForPath.current = activeFilePath;
        setLocalContent(vpsFileContents[activeFilePath]);
        setFileDirty(activeFilePath, false);
        setAiFileContext(vpsFileContents[activeFilePath], activeFilePath);
      }
    }
  }, [isVpsFile, activeFilePath, vpsFileContents, setFileDirty, setAiFileContext]);

  // Reset initialized ref when switching files
  useEffect(() => {
    initializedForPath.current = null;
  }, [activeFilePath]);

  // Keep AI context in sync as user types
  useEffect(() => {
    if (activeFilePath) {
      setAiFileContext(localContent, activeFilePath);
    }
  }, [localContent, activeFilePath, setAiFileContext]);

  const handleEditorChange = (value: string | undefined) => {
    setLocalContent(value || "");
    setFileDirty(activeFilePath || "", true);
  };

  const handleSave = useCallback(() => {
    if (!activeFilePath) return;

    if (isVpsFile) {
      saveVpsFile(activeFilePath, localContent);
      setFileDirty(activeFilePath, false);
    } else {
      saveFile({ data: { path: activeFilePath, content: localContent } }, {
        onSuccess: () => {
          queryClient.setQueryData(getGetFileContentQueryKey({ path: activeFilePath }), (old: unknown) => {
            if (old && typeof old === 'object') return { ...old as object, content: localContent };
            return old;
          });
          setFileDirty(activeFilePath, false);
        }
      });
    }
  }, [activeFilePath, localContent, saveFile, queryClient, setFileDirty, isVpsFile, saveVpsFile]);

  const handleCopyFile = () => {
    navigator.clipboard.writeText(localContent);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const applyWordSuggestion = useCallback((value: string, popup: WordPopup) => {
    const editor = editorRef.current as { executeEdits: (s: string, edits: unknown[]) => void; focus: () => void } | null;
    const monaco = monacoRef.current as { Range: new (sl: number, sc: number, el: number, ec: number) => unknown } | null;
    if (!editor || !monaco) return;
    editor.executeEdits('word-suggestion', [{
      range: new monaco.Range(popup.startLine, popup.startCol, popup.endLine, popup.endCol),
      text: value,
    }]);
    setWordPopup(null);
    editor.focus();
  }, []);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === "s" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        handleSave();
      }
    };
    document.addEventListener("keydown", down);
    return () => document.removeEventListener("keydown", down);
  }, [handleSave]);

  const fileName = activeFilePath?.split("/").pop() || "";

  if (openFiles.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center bg-background text-muted-foreground/50">
        <div className="flex flex-col items-center gap-4">
          <div className="w-16 h-16 rounded-xl border-2 border-dashed border-muted-foreground/20 flex items-center justify-center">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-8 h-8 opacity-50">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /><line x1="16" y1="13" x2="8" y2="13" /><line x1="16" y1="17" x2="8" y2="17" /><polyline points="10 9 9 9 8 9" />
            </svg>
          </div>
          <p className="text-sm">Select a file from the sidebar to start coding</p>
          <p className="text-xs opacity-50">Or ask AI to help you create something new</p>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col min-w-0 bg-background overflow-hidden">
      {/* Tabs */}
      <div className="flex bg-card/50 border-b border-border overflow-x-auto hide-scrollbar">
        {openFiles.map((file) => {
          const isActive = file.path === activeFilePath;
          return (
            <div
              key={file.path}
              className={`flex items-center gap-2 px-3 py-2 text-sm border-r border-border min-w-max cursor-pointer transition-colors group relative
                ${isActive ? "bg-background text-foreground" : "text-muted-foreground hover:bg-background/50"}
              `}
              onClick={() => openFile(file.path)}
            >
              {isActive && <div className="absolute top-0 left-0 right-0 h-0.5 bg-primary" />}
              {file.isVps && <Server className="w-3 h-3 text-emerald-400 shrink-0" />}
              <span className="truncate max-w-[160px] flex items-center gap-1">
                {file.path.split("/").pop()}
                {file.isDirty && (
                  <Circle className="w-1.5 h-1.5 fill-primary text-primary shrink-0" />
                )}
              </span>
              <button
                className="ml-0.5 p-0.5 rounded-sm hover:bg-muted text-muted-foreground hover:text-foreground transition-colors shrink-0"
                onClick={(e) => { e.stopPropagation(); closeFile(file.path); }}
                title="Close"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          );
        })}
      </div>

      {/* Editor toolbar */}
      {activeFilePath && (
        <div className="flex items-center justify-between px-3 py-1 border-b border-border bg-card/30 gap-2">
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground font-mono">{activeFilePath}</span>
            <span className="text-xs text-muted-foreground/40">·</span>
            <span className="text-xs text-muted-foreground/60">{getLanguage(activeFilePath)}</span>
          </div>
          <div className="flex items-center gap-1">
            {/* Word wrap toggle */}
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className={`h-6 w-6 ${wordWrap ? "text-primary bg-primary/10" : "text-muted-foreground"}`}
                  onClick={() => setWordWrap(!wordWrap)}
                >
                  <WrapText className="w-3 h-3" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom" className="text-xs">Word wrap</TooltipContent>
            </Tooltip>

            {/* Copy file content to clipboard */}
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="ghost" size="icon" className="h-6 w-6 text-muted-foreground" onClick={handleCopyFile}>
                  {copied ? <CheckCheck className="w-3 h-3 text-green-500" /> : <Copy className="w-3 h-3" />}
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom" className="text-xs">Copy to clipboard</TooltipContent>
            </Tooltip>

            {/* Save Modified Copy */}
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-6 w-6 text-muted-foreground hover:text-amber-400 transition-colors"
                  onClick={() => void handleSaveCopy()}
                  disabled={isSavingCopy}
                >
                  {isSavingCopy ? <Loader2 className="w-3 h-3 animate-spin" /> : <FilePlus2 className="w-3 h-3" />}
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom" className="text-xs">
                Save modified copy <span className="opacity-60">({fileName.replace(/(\.[^.]+)$/, ".modified$1")})</span>
              </TooltipContent>
            </Tooltip>

            {/* Live preview */}
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-6 w-6 text-muted-foreground hover:text-emerald-400"
                  onClick={handlePreview}
                >
                  <Eye className="w-3 h-3" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom" className="text-xs">
                {canPreviewFile ? "Preview file" : "Open preview URL"}
              </TooltipContent>
            </Tooltip>

            {/* AI Dropdown — reads full file */}
            <AiDropdown
              codeContext={localContent}
              contextLabel={fileName}
              placeholder={`Ask AI about ${fileName}...`}
              variant="inline"
            />
          </div>
        </div>
      )}

      {/* Preview / API Tester dialog */}
      <Dialog open={showPreviewDialog} onOpenChange={setShowPreviewDialog}>
        <DialogContent className="w-[calc(100vw-1rem)] sm:max-w-5xl h-[92dvh] flex flex-col p-0 gap-0">
          <DialogHeader className="px-4 pt-4 pb-0 shrink-0">
            <DialogTitle className="flex items-center gap-2 text-sm">
              <Eye className="w-4 h-4 text-primary" />
              Preview &amp; API Tester
            </DialogTitle>
          </DialogHeader>

          {/* Tabs */}
          <div className="flex gap-0 border-b border-border px-4 mt-3 shrink-0">
            {([
              { id: "project", label: "Preview", icon: Eye },
              { id: "api", label: "API Tester", icon: Play },
              { id: "url", label: "Live Browser", icon: Globe },
            ] as const).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                onClick={() => setPreviewDialogTab(id)}
                className={`flex items-center gap-1.5 px-3 py-2 text-xs font-medium border-b-2 transition-colors -mb-px ${
                  previewDialogTab === id
                    ? "border-primary text-primary"
                    : "border-transparent text-muted-foreground hover:text-foreground"
                }`}
              >
                <Icon className="w-3 h-3" />
                {label}
              </button>
            ))}
          </div>

          <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
            {/* ── Preview tab (srcdoc — identical to chat code-block preview) ── */}
            {previewDialogTab === "project" && (
              <div className="flex flex-col h-full">
                {/* Toolbar */}
                <div className="flex items-center justify-between px-3 py-2 border-b border-border bg-card/50 shrink-0">
                  <span className="text-xs font-mono text-primary/80 font-medium uppercase tracking-wider">
                    {fileLang || "file"}
                  </span>
                  {canPreviewFile ? (
                    <div className="flex items-center gap-1">
                      <button
                        className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground px-2 py-1 rounded hover:bg-accent transition-colors"
                        onClick={() => setSrcdocKey(k => k + 1)}
                        title="Re-render"
                      >
                        <RefreshCcw className="w-3.5 h-3.5" />
                        Refresh
                      </button>
                      <button
                        className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground px-2 py-1 rounded hover:bg-accent transition-colors"
                        onClick={() => {
                          navigator.clipboard.writeText(localContent).then(() => {
                            setPreviewCopied(true);
                            setTimeout(() => setPreviewCopied(false), 1500);
                          }).catch(() => {});
                        }}
                        title="Copy code"
                      >
                        {previewCopied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                        {previewCopied ? "Copied" : "Copy"}
                      </button>
                      <button
                        className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground px-2 py-1 rounded hover:bg-accent transition-colors"
                        onClick={() => {
                          const srcdoc = buildSrcdoc(fileLang, localContent);
                          const blob = new Blob([srcdoc], { type: "text/html" });
                          const url = URL.createObjectURL(blob);
                          window.open(url, "_blank");
                          setTimeout(() => URL.revokeObjectURL(url), 5000);
                        }}
                        title="Open in new tab"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        Open
                      </button>
                    </div>
                  ) : (
                    <span className="text-xs text-muted-foreground">Preview unavailable for this file type</span>
                  )}
                </div>
                {/* Render */}
                {canPreviewFile ? (
                  <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
                    {/* Interactive mode banner — lives above the iframe so iOS touch reaches it */}
                    {previewInteractive && (
                      <div className="flex items-center justify-between bg-blue-500/15 border-b border-blue-500/25 px-3 py-1 shrink-0">
                        <span className="text-[11px] text-blue-400">Interacting with preview</span>
                        <button
                          className="text-[11px] text-blue-300 hover:text-blue-100 px-2 py-0.5 rounded hover:bg-blue-500/20 transition-colors"
                          onClick={() => setPreviewInteractive(false)}
                        >✕ Exit</button>
                      </div>
                    )}
                    <div className="flex-1 bg-white overflow-hidden relative">
                      <iframe
                        key={srcdocKey}
                        srcDoc={buildSrcdoc(fileLang, localContent)}
                        className="w-full h-full border-none"
                        title="File Preview"
                        sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-modals"
                      />
                      {/* Tap-to-interact guard — covers iframe so touches don't get swallowed */}
                      {!previewInteractive && (
                        <div
                          className="absolute inset-0 z-10 flex items-end justify-center pb-5 cursor-pointer"
                          onClick={() => setPreviewInteractive(true)}
                        >
                          <span className="bg-black/60 text-white text-xs px-3 py-1.5 rounded-full backdrop-blur-sm select-none">
                            Tap to interact
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="flex-1 flex flex-col items-center justify-center gap-3 text-muted-foreground p-8 text-center">
                    <Eye className="w-10 h-10 opacity-30" />
                    <p className="text-sm">Preview is available for HTML, CSS, JS, TS, JSX, TSX and SVG files.</p>
                    <p className="text-xs opacity-60">Open a supported file in the editor, then click Preview.</p>
                  </div>
                )}
              </div>
            )}

            {/* ── API Tester tab ── */}
            {previewDialogTab === "api" && (
              <div className="flex flex-col gap-3 overflow-y-auto flex-1 p-4">
                {/* Method + Path */}
                <div className="flex gap-2">
                  <Select value={apiMethod} onValueChange={setApiMethod}>
                    <SelectTrigger className="w-[100px] h-8 text-xs font-mono shrink-0">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {["GET", "POST", "PUT", "PATCH", "DELETE"].map(m => (
                        <SelectItem key={m} value={m} className="text-xs font-mono">{m}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Input
                    value={apiPath}
                    onChange={e => setApiPath(e.target.value)}
                    placeholder="/api/your-endpoint"
                    className="flex-1 h-8 text-xs font-mono"
                    onKeyDown={e => e.key === "Enter" && handleRunApi()}
                  />
                  <Button size="sm" className="h-8 gap-1.5 shrink-0 px-3" onClick={handleRunApi} disabled={apiLoading}>
                    {apiLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                    Send
                  </Button>
                </div>

                {/* Headers */}
                <div>
                  <label className="text-[10px] text-muted-foreground uppercase tracking-wider mb-1 block">Headers (JSON)</label>
                  <textarea
                    className="w-full h-16 rounded-md border border-input bg-background px-3 py-2 text-xs font-mono resize-none focus:outline-none focus:ring-1 focus:ring-ring"
                    value={apiHeaders}
                    onChange={e => setApiHeaders(e.target.value)}
                    spellCheck={false}
                  />
                </div>

                {/* Body — only for POST/PUT/PATCH */}
                {["POST", "PUT", "PATCH"].includes(apiMethod) && (
                  <div>
                    <label className="text-[10px] text-muted-foreground uppercase tracking-wider mb-1 block">Body</label>
                    <textarea
                      className="w-full h-24 rounded-md border border-input bg-background px-3 py-2 text-xs font-mono resize-none focus:outline-none focus:ring-1 focus:ring-ring"
                      value={apiBody}
                      onChange={e => setApiBody(e.target.value)}
                      placeholder='{"key": "value"}'
                      spellCheck={false}
                    />
                  </div>
                )}

                {/* Response */}
                {apiResponse && (
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center gap-2">
                      <span className={`text-xs font-mono font-bold ${apiResponse.status >= 200 && apiResponse.status < 300 ? "text-green-500" : apiResponse.status >= 400 ? "text-red-500" : "text-yellow-500"}`}>
                        {apiResponse.status || "ERR"}
                      </span>
                      <span className="text-[10px] text-muted-foreground">{apiResponse.time}ms</span>
                    </div>
                    <pre className="text-xs font-mono bg-muted/40 rounded-md border border-border p-3 overflow-auto max-h-48 whitespace-pre-wrap break-all">
                      {(() => {
                        try { return JSON.stringify(JSON.parse(apiResponse.body), null, 2); }
                        catch { return apiResponse.body; }
                      })()}
                    </pre>
                  </div>
                )}
              </div>
            )}

            {/* ── Live Browser tab ── */}
            {previewDialogTab === "url" && (
              <div className="flex flex-col h-full">
                {/* Browser bar */}
                <div className="flex items-center gap-2 px-3 py-2 border-b border-border bg-card/50 shrink-0">
                  <div className="flex gap-1 shrink-0">
                    <span className="w-3 h-3 rounded-full bg-red-500/70" />
                    <span className="w-3 h-3 rounded-full bg-amber-500/70" />
                    <span className="w-3 h-3 rounded-full bg-green-500/70" />
                  </div>
                  <input
                    className="flex-1 h-8 rounded-md bg-background border border-border px-3 text-xs font-mono focus:outline-none focus:ring-1 focus:ring-primary"
                    style={{ fontSize: "16px" }}
                    value={livePreviewUrl}
                    onChange={e => {
                      setLivePreviewUrl(e.target.value);
                      try { localStorage.setItem("codehub_preview_url", e.target.value); } catch { /* ignore */ }
                    }}
                    onKeyDown={e => { if (e.key === "Enter") setIframeReloadKey(k => k + 1); }}
                    placeholder="https://your-app.com or http://your-vps-ip:3000"
                  />
                  <button
                    className="shrink-0 p-1.5 rounded hover:bg-accent text-muted-foreground hover:text-foreground transition-colors"
                    onClick={() => setIframeReloadKey(k => k + 1)}
                    title="Reload"
                  >
                    <RefreshCcw className="w-3.5 h-3.5" />
                  </button>
                  <button
                    className="shrink-0 p-1.5 rounded hover:bg-accent text-muted-foreground hover:text-foreground transition-colors"
                    onClick={() => window.open(livePreviewUrl, "_blank")}
                    title="Open in new tab"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </button>
                </div>
                {/* Quick presets */}
                <div className="flex items-center gap-1.5 px-3 py-1.5 border-b border-border bg-card/30 shrink-0 overflow-x-auto">
                  <span className="text-[10px] text-muted-foreground shrink-0">Quick:</span>
                  {[
                    { label: "This App", url: window.location.origin + "/" },
                    { label: "/api/", url: window.location.origin + "/api/" },
                    { label: "localhost:3000", url: "http://localhost:3000/" },
                    { label: "localhost:8080", url: "http://localhost:8080/" },
                    { label: "localhost:5173", url: "http://localhost:5173/" },
                  ].map(({ label, url }) => (
                    <button
                      key={url}
                      className="shrink-0 text-[10px] px-2 py-0.5 rounded border border-border hover:bg-accent text-muted-foreground hover:text-foreground transition-colors"
                      onClick={() => {
                        setLivePreviewUrl(url);
                        try { localStorage.setItem("codehub_preview_url", url); } catch { /* ignore */ }
                        setIframeReloadKey(k => k + 1);
                      }}
                    >{label}</button>
                  ))}
                </div>
                {/* Iframe */}
                <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
                  {liveBrowserInteractive && (
                    <div className="flex items-center justify-between bg-blue-500/15 border-b border-blue-500/25 px-3 py-1 shrink-0">
                      <span className="text-[11px] text-blue-400">Interacting with browser</span>
                      <button
                        className="text-[11px] text-blue-300 hover:text-blue-100 px-2 py-0.5 rounded hover:bg-blue-500/20 transition-colors"
                        onClick={() => setLiveBrowserInteractive(false)}
                      >✕ Exit</button>
                    </div>
                  )}
                  <div className="flex-1 bg-white overflow-hidden relative">
                    <iframe
                      key={iframeReloadKey}
                      src={livePreviewUrl}
                      className="w-full h-full border-none"
                      title="Live Browser"
                      sandbox="allow-same-origin allow-scripts allow-forms allow-popups allow-modals allow-pointer-lock"
                    />
                    {!liveBrowserInteractive && (
                      <div
                        className="absolute inset-0 z-10 flex items-end justify-center pb-5 cursor-pointer"
                        onClick={() => setLiveBrowserInteractive(true)}
                      >
                        <span className="bg-black/60 text-white text-xs px-3 py-1.5 rounded-full backdrop-blur-sm select-none">
                          Tap to interact
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Monaco editor */}
      <div ref={monacoContainerRef} className="flex-1 min-h-0 relative" style={{ touchAction: 'none' }}>
        {isLoading && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-background/50 backdrop-blur-sm">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
          </div>
        )}
        <Editor
          height="100%"
          language={getLanguage(activeFilePath)}
          theme={theme === "dark" ? "vs-dark" : "vs"}
          value={localContent}
          onChange={handleEditorChange}
          onMount={(editor, monaco) => {
            editorRef.current = editor;
            monacoRef.current = monaco;

            editor.onDidChangeCursorPosition(() => {
              const position = editor.getPosition();
              if (!position) { setWordPopup(null); return; }
              const model = editor.getModel();
              if (!model) { setWordPopup(null); return; }
              const wordInfo = model.getWordAtPosition(position);
              if (!wordInfo?.word || wordInfo.word.length < 2) { setWordPopup(null); return; }
              const scrolledPos = editor.getScrolledVisiblePosition(position);
              if (!scrolledPos) { setWordPopup(null); return; }
              const container = monacoContainerRef.current;
              if (!container) { setWordPopup(null); return; }
              const rect = container.getBoundingClientRect();
              const lang = getLanguage(activeFilePath);
              const lineText = model.getLineContent(position.lineNumber);
              const suggestions = computeContextSuggestions(wordInfo.word, lang, lineText);
              if (!suggestions.length) { setWordPopup(null); return; }
              setWordPopup({
                word: wordInfo.word,
                x: rect.left + scrolledPos.left + ((wordInfo.endColumn - wordInfo.startColumn) * 7) / 2,
                y: rect.top + scrolledPos.top,
                startLine: position.lineNumber, startCol: wordInfo.startColumn,
                endLine: position.lineNumber, endCol: wordInfo.endColumn,
                suggestions,
              });
            });

            editor.onDidBlurEditorWidget(() => setWordPopup(null));
            editor.onDidScrollChange(() => setWordPopup(null));
          }}
          options={{
            minimap: { enabled: false },
            fontSize: 14,
            fontFamily: "var(--app-font-mono)",
            lineHeight: 1.5,
            padding: { top: 16 },
            scrollBeyondLastLine: false,
            smoothScrolling: true,
            cursorBlinking: "smooth",
            cursorSmoothCaretAnimation: "on",
            formatOnPaste: true,
            wordWrap: wordWrap ? "on" : "off",
            scrollbar: { alwaysConsumeMouseWheel: false, verticalScrollbarSize: 6, horizontalScrollbarSize: 6 },
            fastScrollSensitivity: 5,
            mouseWheelScrollSensitivity: 1,
            overviewRulerLanes: 0,
          }}
        />

        {/* Floating save button */}
        {activeFileObj?.isDirty && (
          <Button
            size="icon"
            className="absolute bottom-4 right-6 shadow-lg rounded-full"
            onClick={handleSave}
            disabled={isSaving}
          >
            <Save className="w-4 h-4" />
          </Button>
        )}

        {/* Floating AI button (bottom-left corner) */}
        <div className="absolute bottom-4 left-4">
          <AiDropdown
            codeContext={localContent}
            contextLabel={fileName}
            placeholder={`Ask AI about ${fileName}...`}
            variant="button"
            className="shadow-lg"
          />
        </div>

        {/* Contextual suggestion popup */}
        {wordPopup && (
          <div
            className="fixed z-50 flex items-center gap-0.5 bg-popover/95 backdrop-blur border border-border/80 rounded-xl shadow-2xl px-1.5 py-1 pointer-events-auto"
            style={{
              left: wordPopup.x,
              top: wordPopup.y - 6,
              transform: 'translateX(-50%) translateY(-100%)',
              maxWidth: '92vw',
              overflowX: 'auto',
            }}
            onMouseDown={(e) => e.preventDefault()}
          >
            <span className="text-[10px] text-muted-foreground/50 px-1.5 font-mono border-r border-border/40 mr-0.5 pr-2 truncate max-w-[54px] shrink-0">
              {wordPopup.word}
            </span>
            {wordPopup.suggestions.map((s, i) => (
              <button
                key={`${s.label}-${i}`}
                className="flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-lg hover:bg-primary/10 hover:text-primary font-mono transition-colors whitespace-nowrap shrink-0"
                onClick={() => applyWordSuggestion(s.value, wordPopup)}
                title={s.value !== s.label ? s.value : undefined}
              >
                {s.color && s.color !== "transparent" && (
                  <span
                    className="w-3 h-3 rounded-sm border border-white/20 shrink-0 shadow-sm"
                    style={{ backgroundColor: s.color }}
                  />
                )}
                {s.color === "transparent" && (
                  <span className="w-3 h-3 rounded-sm border border-dashed border-white/30 shrink-0" />
                )}
                {s.label}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
