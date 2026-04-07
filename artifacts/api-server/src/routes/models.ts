import { Router, type IRouter } from "express";
import {
  ListModelsResponse,
} from "@workspace/api-zod";
import { getAllStatuses } from "../lib/modelStatus";

const router: IRouter = Router();

const MODELS_API_BASE = "http://145.223.69.146:3016";

router.get("/models", async (req, res): Promise<void> => {
  try {
    const response = await fetch(`${MODELS_API_BASE}/models`);
    if (!response.ok) {
      req.log.warn({ status: response.status }, "Models API returned non-200");
      res.status(502).json({ error: "Models API unavailable" });
      return;
    }
    const raw = await response.json() as unknown;
    const rawObj = raw as Record<string, unknown>;
    const data: unknown[] = Array.isArray(raw)
      ? raw
      : Array.isArray(rawObj.models)
      ? rawObj.models as unknown[]
      : Array.isArray(rawObj.data)
      ? rawObj.data as unknown[]
      : [];

    const statuses = getAllStatuses();
    const normalized = data.map(m => normalizeModel(m, statuses));
    res.json(ListModelsResponse.parse(normalized));
  } catch (err) {
    req.log.error({ err }, "Failed to fetch models");
    res.status(502).json({ error: "Failed to fetch models" });
  }
});

router.get("/models/status", (_req, res): void => {
  res.json(getAllStatuses());
});

function normalizeModel(model: unknown, statuses: Record<string, string>): Record<string, unknown> {
  if (typeof model !== "object" || model === null) {
    return { id: String(model), name: String(model), provider: "unknown" };
  }
  const m = model as Record<string, unknown>;
  const id = String(m.id ?? m.model_id ?? "unknown");
  const provider = String(m.provider ?? m.company ?? extractProvider(id));

  return {
    id,
    name: m.name ?? m.display_name ?? formatModelName(id),
    provider,
    description: m.description ?? m.summary ?? undefined,
    contextLength: m.context_length ?? m.contextLength ?? m.max_tokens ?? undefined,
    isLatest: m.is_latest ?? m.isLatest ?? false,
    status: statuses[id] ?? "unknown",
  };
}

function formatModelName(id: string): string {
  const base = id.includes("/") ? id.split("/").pop()! : id;
  return base
    .replace(/-/g, " ")
    .replace(/\b\w/g, c => c.toUpperCase());
}

function extractProvider(id: string): string {
  if (id.includes("/")) return id.split("/")[0];
  if (id.startsWith("gpt") || id.startsWith("o1") || id.startsWith("o3") || id.startsWith("openai")) return "openai";
  if (id.startsWith("claude")) return "anthropic";
  if (id.startsWith("gemini") || id.startsWith("google")) return "google";
  if (id.startsWith("llama") || id.startsWith("meta")) return "meta";
  if (id.startsWith("mixtral") || id.startsWith("mistral")) return "mistral";
  if (id.startsWith("qwen")) return "qwen";
  if (id.startsWith("groq")) return "groq";
  return "unknown";
}

export default router;
