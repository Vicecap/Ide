import { Router } from "express";
import { db } from "@workspace/db";
import { filesTable } from "@workspace/db/schema";

const router = Router();

function getToken() {
  return process.env["GITHUB_PERSONAL_ACCESS_TOKEN"] ?? process.env["GITHUB_TOKEN"] ?? "";
}

function githubHeaders() {
  const token = getToken();
  return {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

// GET /api/github/status
router.get("/github/status", (_req, res) => {
  res.json({ connected: !!getToken() });
});

// GET /api/github/user
router.get("/github/user", async (_req, res) => {
  if (!getToken()) {
    return res.status(401).json({ error: "GitHub not connected. Please add your GitHub Personal Access Token." });
  }
  try {
    const r = await fetch("https://api.github.com/user", { headers: githubHeaders() });
    if (!r.ok) return res.status(r.status).json({ error: "GitHub API error" });
    const data = await r.json();
    return res.json(data);
  } catch {
    return res.status(500).json({ error: "Failed to reach GitHub" });
  }
});

// GET /api/github/repos
router.get("/github/repos", async (_req, res) => {
  if (!getToken()) {
    return res.status(401).json({ error: "GitHub not connected. Please add your GitHub Personal Access Token." });
  }
  try {
    const r = await fetch(
      "https://api.github.com/user/repos?sort=updated&per_page=50&affiliation=owner,collaborator",
      { headers: githubHeaders() }
    );
    if (!r.ok) return res.status(r.status).json({ error: "Failed to fetch repositories" });
    const data = await r.json();
    return res.json(data);
  } catch {
    return res.status(500).json({ error: "Failed to reach GitHub" });
  }
});

// POST /api/github/import — import a repo's files into virtual filesystem
router.post("/github/import", async (req, res) => {
  if (!getToken()) {
    return res.status(401).json({ error: "GitHub not connected." });
  }

  const { owner, repo, branch = "main" } = req.body as { owner: string; repo: string; branch?: string };
  if (!owner || !repo) {
    return res.status(400).json({ error: "owner and repo are required" });
  }

  try {
    // Get the full file tree
    const treeUrl = `https://api.github.com/repos/${owner}/${repo}/git/trees/${branch}?recursive=1`;
    const treeRes = await fetch(treeUrl, { headers: githubHeaders() });
    if (!treeRes.ok) {
      const err = await treeRes.json() as { message?: string };
      // Try default_branch fallback
      if (branch === "main") {
        const treeRes2 = await fetch(
          `https://api.github.com/repos/${owner}/${repo}/git/trees/master?recursive=1`,
          { headers: githubHeaders() }
        );
        if (!treeRes2.ok) {
          return res.status(treeRes.status).json({ error: err.message || "Failed to get repo tree" });
        }
        const treeData2 = await treeRes2.json() as { tree: Array<{ path: string; type: string; size?: number }> };
        return processTree(treeData2.tree, owner, repo, "master", res);
      }
      return res.status(treeRes.status).json({ error: err.message || "Failed to get repo tree" });
    }
    const treeData = await treeRes.json() as { tree: Array<{ path: string; type: string; size?: number }> };
    return processTree(treeData.tree, owner, repo, branch, res);
  } catch {
    return res.status(500).json({ error: "Import failed" });
  }
});

/** Collect all unique ancestor directory paths for a file path like "src/components/Button.tsx" */
function getAncestorDirs(filePath: string): string[] {
  const parts = filePath.split("/").filter(Boolean);
  const dirs: string[] = [];
  for (let i = 1; i < parts.length; i++) {
    dirs.push(parts.slice(0, i).join("/"));
  }
  return dirs;
}

async function processTree(
  tree: Array<{ path: string; type: string; size?: number }>,
  owner: string,
  repo: string,
  branch: string,
  res: Parameters<Parameters<typeof router.post>[1]>[1]
) {
  const SKIP_EXTENSIONS = [".png", ".jpg", ".jpeg", ".gif", ".ico", ".svg", ".woff", ".woff2", ".ttf", ".eot", ".zip", ".tar", ".gz", ".lock", ".bin", ".exe"];
  const filteredFiles = tree
    .filter(
      (item) =>
        item.type === "blob" &&
        (item.size ?? 0) < 500_000 &&
        !SKIP_EXTENSIONS.some((ext) => item.path.endsWith(ext))
    )
    .slice(0, 60);

  const importedFiles: Array<{ path: string; content: string }> = [];

  // Collect all unique directory paths that need to be created
  const dirsNeeded = new Set<string>();
  // Always create the repo root directory
  dirsNeeded.add(repo);
  for (const item of filteredFiles) {
    for (const dir of getAncestorDirs(`${repo}/${item.path}`)) {
      dirsNeeded.add(dir);
    }
  }

  // Create directory entries first
  for (const dir of dirsNeeded) {
    const vPath = `/${dir}`;
    const name = dir.split("/").pop() ?? dir;
    await db
      .insert(filesTable)
      .values({ path: vPath, name, type: "directory", content: "" })
      .onConflictDoUpdate({ target: filesTable.path, set: { updatedAt: new Date() } });
  }

  // Fetch file contents in parallel chunks of 10
  for (let i = 0; i < filteredFiles.length; i += 10) {
    const chunk = filteredFiles.slice(i, i + 10);
    await Promise.all(
      chunk.map(async (item) => {
        try {
          const contentRes = await fetch(
            `https://api.github.com/repos/${owner}/${repo}/contents/${encodeURIComponent(item.path)}?ref=${branch}`,
            { headers: { ...githubHeaders(), Accept: "application/vnd.github.raw+json" } }
          );
          if (!contentRes.ok) return;
          const content = await contentRes.text();
          const vPath = `/${repo}/${item.path}`;
          const name = item.path.split("/").pop() ?? item.path;
          const ext = name.includes(".") ? name.split(".").pop() : undefined;

          await db
            .insert(filesTable)
            .values({ path: vPath, name, type: "file", content, extension: ext })
            .onConflictDoUpdate({ target: filesTable.path, set: { content, updatedAt: new Date() } });

          importedFiles.push({ path: item.path, content: content.slice(0, 200) });
        } catch {
          // skip individual file errors
        }
      })
    );
  }

  return res.json(importedFiles);
}

export default router;
