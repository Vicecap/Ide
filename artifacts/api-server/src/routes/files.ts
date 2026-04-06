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

  const normalizedDir = dirPath.endsWith("/") ? dirPath : dirPath + "/";

  const files = await db
    .select()
    .from(filesTable)
    .where(like(filesTable.path, `${normalizedDir === "/" ? "" : normalizedDir}%`));

  const filteredFiles = files.filter(f => {
    const relativePath = f.path.substring(normalizedDir === "/" ? 0 : normalizedDir.length);
    return !relativePath.includes("/") || (f.type === "directory" && relativePath.split("/").length === 2);
  });

  res.json(ListFilesResponse.parse(
    filteredFiles.map(f => ({
      name: f.name,
      path: f.path,
      type: f.type,
      size: f.size,
      extension: f.extension,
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

export default router;
