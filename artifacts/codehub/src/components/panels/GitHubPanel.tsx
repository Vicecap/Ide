import React, { useState, useEffect } from "react";
import { useWorkspaceStore } from "@/store/workspace";
import { getListFilesQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Badge } from "@/components/ui/badge";
import {
  Github,
  Star,
  GitFork,
  Lock,
  Globe,
  Search,
  Download,
  ExternalLink,
  Loader2,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
} from "lucide-react";

interface GitHubRepo {
  id: number;
  name: string;
  full_name: string;
  description: string | null;
  private: boolean;
  stargazers_count: number;
  forks_count: number;
  language: string | null;
  updated_at: string;
  html_url: string;
  default_branch: string;
}

interface GitHubUser {
  login: string;
  name: string | null;
  avatar_url: string;
  public_repos: number;
}

const LANG_COLORS: Record<string, string> = {
  TypeScript: "#3178c6",
  JavaScript: "#f1e05a",
  Python: "#3572A5",
  Rust: "#dea584",
  Go: "#00ADD8",
  Java: "#b07219",
  "C#": "#239120",
  CSS: "#563d7c",
  HTML: "#e34c26",
  Ruby: "#701516",
  PHP: "#4F5D95",
  Swift: "#F05138",
};

export function GitHubPanel() {
  const { githubConnected, setGithubConnected, openFile } = useWorkspaceStore();
  const [repos, setRepos] = useState<GitHubRepo[]>([]);
  const [user, setUser] = useState<GitHubUser | null>(null);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [importingRepo, setImportingRepo] = useState<string | null>(null);
  const [importedRepos, setImportedRepos] = useState<Set<string>>(new Set());
  const [importErrors, setImportErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const queryClient = useQueryClient();

  const fetchGitHub = async () => {
    setLoading(true);
    setError(null);
    try {
      const [reposRes, userRes] = await Promise.all([
        fetch("/api/github/repos"),
        fetch("/api/github/user"),
      ]);
      if (!reposRes.ok) {
        const err = await reposRes.json().catch(() => ({})) as { error?: string };
        setError(err.error || "GitHub not connected");
        setGithubConnected(false);
        return;
      }
      const [reposData, userData] = await Promise.all([reposRes.json(), userRes.json()]) as [GitHubRepo[], GitHubUser];
      setRepos(reposData);
      setUser(userData);
      setGithubConnected(true);
    } catch {
      setError("Failed to connect to GitHub");
      setGithubConnected(false);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchGitHub();
  }, []);

  const importRepo = async (repo: GitHubRepo) => {
    setImportingRepo(repo.name);
    try {
      const res = await fetch(`/api/github/import`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ owner: repo.full_name.split("/")[0], repo: repo.name, branch: repo.default_branch }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({})) as { error?: string };
        throw new Error(err.error || "Import failed");
      }
      const files = await res.json() as Array<{ path: string; content: string }>;
      if (!Array.isArray(files) || files.length === 0) {
        throw new Error("No files were imported — the repo may be empty or too large.");
      }
      // Backend already saved files to DB — just refresh the file list
      await queryClient.invalidateQueries({ queryKey: getListFilesQueryKey() });
      setImportedRepos((prev) => new Set([...prev, repo.name]));
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Import failed";
      setImportErrors((prev) => ({ ...prev, [repo.name]: msg }));
    } finally {
      setImportingRepo(null);
    }
  };

  const filtered = repos.filter(
    (r) =>
      r.name.toLowerCase().includes(search.toLowerCase()) ||
      (r.description || "").toLowerCase().includes(search.toLowerCase())
  );

  if (!githubConnected && !loading) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-6 p-6 text-center">
        <div className="w-16 h-16 rounded-2xl bg-muted flex items-center justify-center">
          <Github className="w-8 h-8 text-muted-foreground" />
        </div>
        <div>
          <h3 className="font-semibold text-sm mb-1">GitHub not connected</h3>
          <p className="text-xs text-muted-foreground max-w-[240px]">
            {error || "Connect your GitHub account to browse and import repositories."}
          </p>
        </div>
        <div className="flex flex-col gap-2 w-full max-w-[200px]">
          <Button size="sm" className="gap-2 w-full" onClick={fetchGitHub}>
            <RefreshCw className="w-3.5 h-3.5" />
            Try again
          </Button>
          <p className="text-xs text-muted-foreground">
            Click "Connect GitHub" at the top to authorize access.
          </p>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full gap-2 text-muted-foreground">
        <Loader2 className="w-5 h-5 animate-spin" />
        <span className="text-sm">Loading repositories...</span>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      {/* User header */}
      {user && (
        <div className="flex items-center gap-3 p-3 border-b border-border bg-card/50">
          <img src={user.avatar_url} alt={user.login} className="w-8 h-8 rounded-full" />
          <div className="flex-1 min-w-0">
            <div className="text-sm font-medium truncate">{user.name || user.login}</div>
            <div className="text-xs text-muted-foreground">@{user.login} · {user.public_repos} repos</div>
          </div>
          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={fetchGitHub}>
            <RefreshCw className="w-3.5 h-3.5" />
          </Button>
        </div>
      )}

      {/* Search */}
      <div className="p-2 border-b border-border">
        <div className="relative">
          <Search className="w-3.5 h-3.5 absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="h-7 pl-7 text-xs"
            placeholder="Search repositories..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      {/* Repos list */}
      <ScrollArea className="flex-1">
        <div className="p-2 flex flex-col gap-1.5">
          {filtered.map((repo) => {
            const isImporting = importingRepo === repo.name;
            const isImported = importedRepos.has(repo.name);
            const importError = importErrors[repo.name];

            return (
              <div
                key={repo.id}
                className="rounded-lg border border-border bg-card p-3 flex flex-col gap-2 hover:border-border/80 transition-colors"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5 mb-0.5">
                      {repo.private ? (
                        <Lock className="w-3 h-3 text-muted-foreground shrink-0" />
                      ) : (
                        <Globe className="w-3 h-3 text-muted-foreground shrink-0" />
                      )}
                      <span className="text-sm font-medium truncate">{repo.name}</span>
                    </div>
                    {repo.description && (
                      <p className="text-xs text-muted-foreground line-clamp-2">{repo.description}</p>
                    )}
                  </div>
                  <a
                    href={repo.html_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="shrink-0 text-muted-foreground hover:text-foreground transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-3 text-xs text-muted-foreground">
                    {repo.language && (
                      <div className="flex items-center gap-1">
                        <span
                          className="w-2 h-2 rounded-full"
                          style={{ background: LANG_COLORS[repo.language] || "#888" }}
                        />
                        {repo.language}
                      </div>
                    )}
                    <div className="flex items-center gap-1">
                      <Star className="w-3 h-3" />
                      {repo.stargazers_count}
                    </div>
                    <div className="flex items-center gap-1">
                      <GitFork className="w-3 h-3" />
                      {repo.forks_count}
                    </div>
                  </div>

                  {isImported ? (
                    <Badge variant="secondary" className="text-xs gap-1 py-0">
                      <CheckCircle2 className="w-3 h-3 text-green-500" />
                      Imported
                    </Badge>
                  ) : importError ? (
                    <div className="flex items-center gap-1">
                      <AlertCircle className="w-3 h-3 text-destructive shrink-0" />
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-6 text-xs gap-1 px-2 border-destructive/50 text-destructive"
                        onClick={() => {
                          setImportErrors((p) => { const n = {...p}; delete n[repo.name]; return n; });
                          importRepo(repo);
                        }}
                        disabled={!!importingRepo}
                      >
                        Retry
                      </Button>
                    </div>
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-6 text-xs gap-1 px-2"
                      onClick={() => importRepo(repo)}
                      disabled={!!importingRepo}
                    >
                      {isImporting ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Download className="w-3 h-3" />
                      )}
                      {isImporting ? "Importing..." : "Import"}
                    </Button>
                  )}
                </div>
                {importError && (
                  <p className="text-xs text-destructive">{importError}</p>
                )}
              </div>
            );
          })}
          {filtered.length === 0 && (
            <div className="text-center py-8 text-xs text-muted-foreground">No repositories found</div>
          )}
        </div>
      </ScrollArea>
    </div>
  );
}
