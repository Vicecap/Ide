import { Router, type IRouter } from "express";
import {
  GenerateImageBody,
  GenerateImageResponse,
  GenerateVideoBody,
  GenerateVideoResponse,
} from "@workspace/api-zod";

const router: IRouter = Router();
const GEN_API_BASE = "http://145.223.69.146:3016";

router.post("/generate/image", async (req, res): Promise<void> => {
  const parsed = GenerateImageBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const { prompt, model = "qwen-image", n = 1, size } = parsed.data;

  try {
    const body: Record<string, unknown> = { prompt, model, n };
    if (size) body.size = size;

    const response = await fetch(`${GEN_API_BASE}/images/generations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    const rawText = await response.text();

    if (!response.ok) {
      req.log.warn({ status: response.status, body: rawText.slice(0, 200) }, "Image gen API error");
      res.status(502).json({ error: `Image generation failed: HTTP ${response.status}` });
      return;
    }

    const data = JSON.parse(rawText) as Record<string, unknown>;
    const items = Array.isArray(data.data) ? data.data as Record<string, unknown>[] : [];
    const first = items[0] ?? {};

    res.json(GenerateImageResponse.parse({
      url: String(first.url ?? ""),
      revisedPrompt: first.revised_prompt ? String(first.revised_prompt) : undefined,
    }));
  } catch (err) {
    req.log.error({ err }, "Image generation request failed");
    res.status(502).json({ error: "Could not reach image generation service" });
  }
});

router.post("/generate/video", async (req, res): Promise<void> => {
  const parsed = GenerateVideoBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const { prompt, model = "qwen-video" } = parsed.data;

  try {
    const response = await fetch(`${GEN_API_BASE}/videos/generations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt, model }),
    });

    const rawText = await response.text();

    if (!response.ok) {
      req.log.warn({ status: response.status, body: rawText.slice(0, 200) }, "Video gen API error");
      res.status(502).json({ error: `Video generation failed: HTTP ${response.status}` });
      return;
    }

    let data: Record<string, unknown> = {};
    try { data = JSON.parse(rawText) as Record<string, unknown>; } catch { /* empty */ }

    const items = Array.isArray(data.data) ? data.data as Record<string, unknown>[] : [];
    const first = items[0] ?? data;
    const url = first.url ? String(first.url) : undefined;

    res.json(GenerateVideoResponse.parse({
      url,
      message: url ? undefined : "Video generation is processing — check back shortly.",
    }));
  } catch (err) {
    req.log.error({ err }, "Video generation request failed");
    res.status(502).json({ error: "Could not reach video generation service" });
  }
});

export default router;
