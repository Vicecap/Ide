import { Router, type IRouter } from "express";
import {
  ListModelsResponse,
  ListAllModelsResponse,
  ListModelsByProviderQueryParams,
  ListModelsByProviderResponse,
} from "@workspace/api-zod";
import { getAllStatuses } from "../lib/modelStatus";

const router: IRouter = Router();

const MODELS_API_BASE = "http://145.223.69.146:3016";

router.get("/models", async (req, res): Promise<void> => {
  try {
    const response = await fetch(`${MODELS_API_BASE}/api/models`);
    if (!response.ok) {
      req.log.warn({ status: response.status }, "Models API returned non-200");
      res.status(502).json({ error: "Models API unavailable" });
      return;
    }
    const raw = await response.json() as unknown;
    const data = Array.isArray(raw) ? raw : ((raw as Record<string, unknown>).models as unknown[] ?? []);
    const normalized = data.map(normalizeModel);
    res.json(ListModelsResponse.parse(normalized));
  } catch (err) {
    req.log.error({ err }, "Failed to fetch models");
    res.status(502).json({ error: "Failed to fetch models" });
  }
});

router.get("/models/latest", async (req, res): Promise<void> => {
  try {
    const response = await fetch(`${MODELS_API_BASE}/api/models/latest`);
    if (!response.ok) {
      req.log.warn({ status: response.status }, "Models/latest API returned non-200");
      res.status(502).json({ error: "Models API unavailable" });
      return;
    }
    const raw = await response.json() as unknown;
    const data = Array.isArray(raw) ? raw : ((raw as Record<string, unknown>).models as unknown[] ?? []);
    const normalized = data.map(normalizeModel);
    res.json(ListAllModelsResponse.parse(normalized));
  } catch (err) {
    req.log.error({ err }, "Failed to fetch all models");
    res.status(502).json({ error: "Failed to fetch models" });
  }
});

router.get("/models/provider", async (req, res): Promise<void> => {
  const parsed = ListModelsByProviderQueryParams.safeParse(req.query);
  const provider = parsed.success ? parsed.data.provider : undefined;

  try {
    const url = provider
      ? `${MODELS_API_BASE}/api/models/provider?provider=${encodeURIComponent(provider)}`
      : `${MODELS_API_BASE}/api/models/provider`;
    const response = await fetch(url);
    if (!response.ok) {
      req.log.warn({ status: response.status }, "Models/provider API returned non-200");
      res.status(502).json({ error: "Models API unavailable" });
      return;
    }
    const raw = await response.json() as unknown;
    const data = Array.isArray(raw) ? raw : ((raw as Record<string, unknown>).models as unknown[] ?? []);
    const normalized = data.map(normalizeModel);
    res.json(ListModelsByProviderResponse.parse(normalized));
  } catch (err) {
    req.log.error({ err }, "Failed to fetch models by provider");
    res.status(502).json({ error: "Failed to fetch models" });
  }
});

router.get("/models/status", (_req, res): void => {
  res.json(getAllStatuses());
});

function normalizeModel(model: unknown): Record<string, unknown> {
  if (typeof model !== "object" || model === null) {
    return { id: String(model), name: String(model), provider: "unknown" };
  }
  const m = model as Record<string, unknown>;
  return {
    id: m.id ?? m.model_id ?? m.name ?? "unknown",
    name: m.name ?? m.display_name ?? m.id ?? "Unknown",
    provider: m.provider ?? m.company ?? extractProvider(String(m.id ?? "")),
    description: m.description ?? m.summary ?? undefined,
    contextLength: m.context_length ?? m.contextLength ?? m.max_tokens ?? undefined,
    isLatest: m.is_latest ?? m.isLatest ?? false,
  };
}

function extractProvider(id: string): string {
  if (id.includes("/")) return id.split("/")[0];
  if (id.includes(":")) return id.split(":")[0];
  if (id.startsWith("gpt") || id.startsWith("o1") || id.startsWith("o3")) return "openai";
  if (id.startsWith("claude")) return "anthropic";
  if (id.startsWith("gemini")) return "google";
  if (id.startsWith("llama") || id.startsWith("meta")) return "meta";
  if (id.startsWith("mixtral") || id.startsWith("mistral")) return "mistral";
  return "unknown";
}

export default router;
