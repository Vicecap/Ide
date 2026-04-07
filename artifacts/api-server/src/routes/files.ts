import { Router, type IRouter } from "express";
import { eq, like } from "drizzle-orm";
import { db, filesTable } from "@workspace/db";
import {
  ListFilesQueryParams,
  ListFilesResponse,
  CreateFileBody,
  GetFileContentQueryParams,
  GetFileContentResponse,
  SaveFileContentBody,
  SaveFileContentResponse,
} from "@workspace/api-zod";

const router: IRouter = Router();

const LANG_MAP: Record<string, string> = {
  ts: "typescript", tsx: "typescript", js: "javascript", jsx: "javascript",
  py: "python", rs: "rust", go: "go", java: "java", cpp: "cpp", c: "c",
  cs: "csharp", rb: "ruby", php: "php", swift: "swift", kt: "kotlin",
  sh: "bash", bash: "bash", zsh: "bash", md: "markdown", json: "json",
  yaml: "yaml", yml: "yaml", toml: "toml", html: "html", css: "css",
  scss: "scss", sass: "scss", sql: "sql", graphql: "graphql", xml: "xml",
  txt: "plaintext", env: "plaintext", gitignore: "plaintext",
};

router.get("/files", async (req, res): Promise<void> => {
  const parsed = ListFilesQueryParams.safeParse(req.query);
  const dirPath = parsed.success && parsed.data.path ? parsed.data.path : "/";

  const normalizedDir = dirPath === "/" ? "/" : (dirPath.endsWith("/") ? dirPath : dirPath + "/");

  const files = await db
    .select()
    .from(filesTable)
    .where(like(filesTable.path, `${normalizedDir === "/" ? "/" : normalizedDir}%`));

  const filteredFiles = files.filter(f => {
    // Strip the leading directory prefix to get the relative segment
    const relativePath = normalizedDir === "/"
      ? f.path.replace(/^\//, "")           // strip leading "/" for root
      : f.path.substring(normalizedDir.length); // strip "parent/" prefix
    // Show only direct children: no "/" in relative path (file) OR exactly one "/" at end (dir)
    return !relativePath.includes("/") || (f.type === "directory" && relativePath.replace(/\/$/, "").split("/").length === 1);
  });

  res.json(ListFilesResponse.parse(
    filteredFiles.map(f => ({
      name: f.name,
      path: f.path,
      type: f.type,
      size: f.size ?? 0,
      extension: f.extension ?? undefined,
      updatedAt: f.updatedAt.toISOString(),
    }))
  ));
});

router.post("/files", async (req, res): Promise<void> => {
  const parsed = CreateFileBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const { path, type, content } = parsed.data;
  const name = path.split("/").filter(Boolean).pop() ?? path;
  const ext = name.includes(".") ? name.split(".").pop() : undefined;

  const [file] = await db
    .insert(filesTable)
    .values({
      name,
      path,
      type,
      content: content ?? "",
      size: (content ?? "").length,
      extension: ext,
    })
    .returning();

  res.status(201).json({
    name: file.name,
    path: file.path,
    type: file.type,
    size: file.size,
    extension: file.extension,
    updatedAt: file.updatedAt.toISOString(),
  });
});

router.get("/files/content", async (req, res): Promise<void> => {
  const parsed = GetFileContentQueryParams.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const [file] = await db
    .select()
    .from(filesTable)
    .where(eq(filesTable.path, parsed.data.path));

  if (!file) {
    res.status(404).json({ error: "File not found" });
    return;
  }

  const ext = file.extension ?? "";
  res.json(GetFileContentResponse.parse({
    path: file.path,
    content: file.content,
    language: LANG_MAP[ext] ?? "plaintext",
    size: file.size,
  }));
});

router.put("/files/content", async (req, res): Promise<void> => {
  const parsed = SaveFileContentBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const { path, content } = parsed.data;
  const [file] = await db
    .update(filesTable)
    .set({ content, size: content.length, updatedAt: new Date() })
    .where(eq(filesTable.path, path))
    .returning();

  if (!file) {
    res.status(404).json({ error: "File not found" });
    return;
  }

  const ext = file.extension ?? "";
  res.json(SaveFileContentResponse.parse({
    path: file.path,
    content: file.content,
    language: LANG_MAP[ext] ?? "plaintext",
    size: file.size,
  }));
});

// ── Full-project static server ────────────────────────────────────────────
// GET /api/files/serve/*path — serves ANY project file by URL path.
// HTML files get a <base> tag so relative assets (./main.js, ./styles.css) all
// resolve through this same endpoint, making multi-file previews work correctly.
const SERVE_MIME: Record<string, string> = {
  html: "text/html", htm: "text/html", css: "text/css",
  js: "application/javascript", mjs: "application/javascript",
  jsx: "application/javascript", ts: "text/plain", tsx: "text/plain",
  json: "application/json", xml: "application/xml", svg: "image/svg+xml",
  md: "text/markdown", txt: "text/plain", ico: "image/x-icon",
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif",
  webp: "image/webp", woff: "font/woff", woff2: "font/woff2",
};

router.get("/files/serve", async (req, res): Promise<void> => {
  // /files/serve with no path → serve /index.html
  const [file] = await db.select().from(filesTable).where(eq(filesTable.path, "/index.html"));
  if (!file) { res.status(404).send("No index.html found in project"); return; }
  const basePath = (req.baseUrl || "") + "/files/serve";
  let content = file.content.replace(
    /(<head[^>]*>)/i,
    `$1<base href="${basePath}/"><meta name="viewport" content="width=device-width,initial-scale=1">`
  );
  res.header("Content-Type", "text/html; charset=utf-8")
     .header("X-Frame-Options", "SAMEORIGIN")
     .header("Cache-Control", "no-store")
     .send(content);
});

router.get("/files/serve/*filePath", async (req, res): Promise<void> => {
  const segments = (req.params as Record<string, string>).filePath ?? "";
  const dbPath = "/" + segments;

  const [file] = await db.select().from(filesTable).where(eq(filesTable.path, dbPath));
  if (!file) { res.status(404).send(`File not found: ${dbPath}`); return; }

  const ext = (file.extension ?? "").toLowerCase();
  const mime = SERVE_MIME[ext] ?? "text/plain";

  let content = file.content;
  if (ext === "html" || ext === "htm") {
    const basePath = (req.baseUrl || "") + "/files/serve/";
    content = content.replace(
      /(<head[^>]*>)/i,
      `$1<base href="${basePath}"><meta name="viewport" content="width=device-width,initial-scale=1">`
    );
  }

  res.header("Content-Type", `${mime}; charset=utf-8`)
     .header("X-Frame-Options", "SAMEORIGIN")
     .header("Cache-Control", "no-store")
     .send(content);
});

// Serve a file as raw content with the correct MIME type (for live preview)
router.get("/files/preview", async (req, res): Promise<void> => {
  const path = typeof req.query.path === "string" ? req.query.path : "";
  if (!path) {
    res.status(400).send("?path= is required");
    return;
  }

  const [file] = await db
    .select()
    .from(filesTable)
    .where(eq(filesTable.path, path));

  if (!file) {
    res.status(404).send("File not found");
    return;
  }

  const MIME: Record<string, string> = {
    html: "text/html", htm: "text/html", css: "text/css", js: "application/javascript",
    jsx: "application/javascript", ts: "text/plain", tsx: "text/plain",
    json: "application/json", xml: "application/xml", svg: "image/svg+xml",
    md: "text/markdown", txt: "text/plain",
  };
  const ext = file.extension ?? "";
  const mime = MIME[ext] ?? "text/plain";

  // For HTML, inject a base tag so relative assets resolve from the same origin
  let content = file.content;
  if (ext === "html" || ext === "htm") {
    content = content.replace(
      /(<head[^>]*>)/i,
      `$1<base href="${path.split("/").slice(0, -1).join("/") || "/"}/"><meta name="viewport" content="width=device-width,initial-scale=1">`
    );
  }

  res
    .status(200)
    .header("Content-Type", `${mime}; charset=utf-8`)
    .header("X-Frame-Options", "SAMEORIGIN")
    .header("Cache-Control", "no-store")
    .send(content);
});

export default router;
