/**
 * In-memory cache tracking which models are responding correctly.
 * Updated automatically every time a chat request succeeds or fails.
 * "ok" = last response was real AI output
 * "fail" = last response was a generic fallback / error string
 */
export type ModelStatusValue = "ok" | "fail" | "unknown";

export interface ModelStatusEntry {
  status: ModelStatusValue;
  checkedAt: number;
}

const cache = new Map<string, ModelStatusEntry>();

export function setModelStatus(modelId: string, status: "ok" | "fail"): void {
  cache.set(modelId, { status, checkedAt: Date.now() });
}

export function getModelStatus(modelId: string): ModelStatusValue {
  return cache.get(modelId)?.status ?? "unknown";
}

export function getAllStatuses(): Record<string, ModelStatusValue> {
  const out: Record<string, ModelStatusValue> = {};
  for (const [k, v] of cache) out[k] = v.status;
  return out;
}
