/** Languages that can be meaningfully rendered in an iframe */
export const PREVIEWABLE = new Set([
  "html", "css", "javascript", "js", "jsx", "ts", "tsx", "typescript", "svg",
]);

/** Map a file extension / Monaco language id to a simple key */
export function langFromPath(path: string | null | undefined): string {
  if (!path) return "";
  if (path.endsWith(".html") || path.endsWith(".htm")) return "html";
  if (path.endsWith(".css")) return "css";
  if (path.endsWith(".js")) return "js";
  if (path.endsWith(".jsx")) return "jsx";
  if (path.endsWith(".ts")) return "ts";
  if (path.endsWith(".tsx")) return "tsx";
  if (path.endsWith(".svg")) return "svg";
  return "";
}

/**
 * Build an HTML srcdoc string from a code/file block so it renders in a
 * sandboxed iframe — same output for both the chat code-block preview and
 * the editor file preview.
 */
export function buildSrcdoc(lang: string, code: string): string {
  const l = lang.toLowerCase();

  if (l === "svg") {
    return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>body{margin:0;display:flex;align-items:center;justify-content:center;min-height:100vh;background:#f5f5f5}</style></head><body>${code}</body></html>`;
  }

  if (l === "css") {
    return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>body{margin:24px;font-family:system-ui,sans-serif;background:#fff;color:#111}${code}</style></head><body><h1>Heading</h1><p>Paragraph text for CSS preview.</p><button>Button</button>&nbsp;<input placeholder="Input field"><br><br><a href="#">Anchor link</a><ul><li>List item 1</li><li>List item 2</li></ul></body></html>`;
  }

  if (["js", "jsx", "ts", "tsx", "javascript", "typescript"].includes(l)) {
    return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>body{margin:16px;font-family:monospace;font-size:13px;background:#1e1e2e;color:#cdd6f4}#out{white-space:pre-wrap;padding:8px;border:1px solid #313244;border-radius:6px;min-height:48px}</style></head><body><div id="out"></div><script>const _l=console.log.bind(console);console.log=(...a)=>{const el=document.getElementById('out');el.textContent+=a.map(x=>{try{return JSON.stringify(x,null,2)}catch{return String(x)}}).join(' ')+'\\n';_l(...a)};try{${code}}catch(e){document.getElementById('out').textContent='\\u274c '+e.message}</script></body></html>`;
  }

  // HTML and everything else — render as-is
  return code;
}
