import { Router } from "express";
import { db } from "@workspace/db";
import { filesTable } from "@workspace/db/schema";

const router = Router();

const GITHUB_TOKEN = process.env["GITHUB_TOKEN"] ?? "";

function githubHeaders() {
  return {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    ...(GITHUB_TOKEN ? { Authorization: `Bearer ${GITHUB_TOKEN}` } : {}),
  };
}

// GET /api/github/status — check if connected
router.get("/github/status", (_req, res) => {
  res.json({ connected: !!GITHUB_TOKEN });
});

// GET /api/github/user — authenticated user info
router.get("/github/user", async (_req, res) => {
  if (!GITHUB_TOKEN) {
    return res.status(401).json({ error: "GitHub not connected. Please connect your GitHub account." });
  }
  try {
    const r = await fetch("https://api.github.com/user", { headers: githubHeaders() });
    if (!r.ok) return res.status(r.status).json({ error: "GitHub API error" });
    const data = await r.json();
    return res.json(data);
  } catch (e) {
    return res.status(500).json({ error: "Failed to reach GitHub" });
  }
});

// GET /api/github/repos — list user repos
router.get("/github/repos", async (_req, res) => {
  if (!GITHUB_TOKEN) {
    return res.status(401).json({ error: "GitHub not connected. Please connect your GitHub account." });
  }
  try {
    const r = await fetch(
      "https://api.github.com/user/repos?sort=updated&per_page=50&affiliation=owner,collaborator",
      { headers: githubHeaders() }
    );
    if (!r.ok) return res.status(r.status).json({ error: "Failed to fetch repositories" });
    const data = await r.json();
    return res.json(data);
  } catch (e) {
    return res.status(500).json({ error: "Failed to reach GitHub" });
  }
});

// POST /api/github/import — import a repo's files into virtual filesystem
router.post("/github/import", async (req, res) => {
  if (!GITHUB_TOKEN) {
    return res.status(401).json({ error: "GitHub not connected." });
  }

  const { owner, repo, branch = "main" } = req.body as { owner: string; repo: string; branch?: string };
  if (!owner || !repo) {
    return res.status(400).json({ error: "owner and repo are required" });
  }

  try {
    // Get the tree
    const treeUrl = `https://api.github.com/repos/${owner}/${repo}/git/trees/${branch}?recursive=1`;
    const treeRes = await fetch(treeUrl, { headers: githubHeaders() });
    if (!treeRes.ok) {
      const err = await treeRes.json() as { message?: string };
      return res.status(treeRes.status).json({ error: err.message || "Failed to get repo tree" });
    }
    const treeData = await treeRes.json() as { tree: Array<{ path: string; type: string; size?: number; url?: string }> };

    // Filter blobs (files), skip large files > 500KB and binary-looking paths
    const SKIP_EXTENSIONS = [".png", ".jpg", ".jpeg", ".gif", ".ico", ".svg", ".woff", ".woff2", ".ttf", ".eot", ".zip", ".tar", ".gz", ".lock"];
    const filteredFiles = treeData.tree
      .filter(
        (item) =>
          item.type === "blob" &&
          (item.size ?? 0) < 500_000 &&
          !SKIP_EXTENSIONS.some((ext) => item.path.endsWith(ext))
      )
      .slice(0, 50); // Limit to 50 files

    const importedFiles: Array<{ path: string; content: string }> = [];

    // Fetch file contents in parallel (max 10 at a time)
    const chunks = [];
    for (let i = 0; i < filteredFiles.length; i += 10) {
      chunks.push(filteredFiles.slice(i, i + 10));
    }

    for (const chunk of chunks) {
      await Promise.all(
        chunk.map(async (item) => {
          try {
            const contentRes = await fetch(
              `https://api.github.com/repos/${owner}/${repo}/contents/${item.path}?ref=${branch}`,
              { headers: { ...githubHeaders(), Accept: "application/vnd.github.raw+json" } }
            );
            if (!contentRes.ok) return;
            const content = await contentRes.text();
            const vPath = `/${repo}/${item.path}`;

            // Upsert into DB
            await db
              .insert(filesTable)
              .values({ path: vPath, name: item.path.split("/").pop() ?? item.path, type: "file", content })
              .onConflictDoUpdate({ target: filesTable.path, set: { content, updatedAt: new Date() } });

            importedFiles.push({ path: item.path, content: content.slice(0, 200) });
          } catch {
            // skip
          }
        })
      );
    }

    return res.json(importedFiles);
  } catch (e) {
    return res.status(500).json({ error: "Import failed" });
  }
});

export default router;
