import { Router } from "express";
import * as fs from "fs";
import * as path from "path";

const router = Router();

const ALLOWED_ROOTS = ["/home/runner", "/tmp", "/var/log", "/etc", "/opt", "/root"];

function isAllowed(p: string): boolean {
  const resolved = path.resolve(p);
  return ALLOWED_ROOTS.some((r) => resolved === r || resolved.startsWith(r + "/"));
}

interface LocalFile {
  path: string;
  name: string;
  isDir: boolean;
  size: number;
  mtime: number;
}

// GET /api/local-files?path=/home/runner
router.get("/local-files", (req, res) => {
  const reqPath = (req.query.path as string) || "/home/runner/workspace";
  const resolved = path.resolve(reqPath);

  if (!isAllowed(resolved)) {
    return res.status(403).json({ error: "Path not allowed" });
  }

  try {
    const entries = fs.readdirSync(resolved, { withFileTypes: true });
    const files: LocalFile[] = entries
      .filter((e) => !e.name.startsWith(".") || e.name === ".env")
      .map((e) => {
        const fullPath = path.join(resolved, e.name);
        let size = 0;
        let mtime = 0;
        try {
          const stat = fs.statSync(fullPath);
          size = stat.size;
          mtime = stat.mtimeMs;
        } catch {}
        return {
          path: fullPath,
          name: e.name,
          isDir: e.isDirectory(),
          size,
          mtime,
        };
      })
      .sort((a, b) => {
        if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
        return a.name.localeCompare(b.name);
      });

    return res.json({ path: resolved, files });
  } catch (err: any) {
    return res.status(500).json({ error: err.message ?? "Failed to list directory" });
  }
});

// GET /api/local-files/read?path=/home/runner/workspace/file.ts
router.get("/local-files/read", (req, res) => {
  const reqPath = (req.query.path as string) || "";
  if (!reqPath) return res.status(400).json({ error: "path required" });
  const resolved = path.resolve(reqPath);

  if (!isAllowed(resolved)) {
    return res.status(403).json({ error: "Path not allowed" });
  }

  try {
    const content = fs.readFileSync(resolved, "utf8");
    return res.json({ path: resolved, content });
  } catch (err: any) {
    return res.status(500).json({ error: err.message ?? "Read failed" });
  }
});

export default router;
