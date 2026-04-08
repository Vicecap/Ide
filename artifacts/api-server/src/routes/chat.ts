import { Router, type IRouter } from "express";
import { eq, desc } from "drizzle-orm";
import { db, chatSessionsTable, chatMessagesTable } from "@workspace/db";
import { setModelStatus } from "../lib/modelStatus";
import {
  SendChatMessageBody,
  SendChatMessageResponse,
  CreateChatSessionBody,
  GetChatSessionParams,
  DeleteChatSessionParams,
  ListChatSessionsResponse,
  GetChatSessionResponse,
} from "@workspace/api-zod";

const router: IRouter = Router();

const CHAT_API_BASE = "http://145.223.69.146:3016";

router.get("/chat/sessions", async (req, res): Promise<void> => {
  const sessions = await db
    .select()
    .from(chatSessionsTable)
    .orderBy(desc(chatSessionsTable.updatedAt));
  res.json(ListChatSessionsResponse.parse(
    sessions.map(s => ({
      ...s,
      id: String(s.id),
      createdAt: s.createdAt.toISOString(),
      updatedAt: s.updatedAt.toISOString(),
    }))
  ));
});

router.post("/chat/sessions", async (req, res): Promise<void> => {
  const parsed = CreateChatSessionBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const [session] = await db
    .insert(chatSessionsTable)
    .values({ title: parsed.data.title, model: parsed.data.model })
    .returning();

  res.status(201).json({
    id: String(session.id),
    title: session.title,
    model: session.model,
    messageCount: session.messageCount,
    createdAt: session.createdAt.toISOString(),
    updatedAt: session.updatedAt.toISOString(),
  });
});

router.get("/chat/sessions/:sessionId", async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.sessionId) ? req.params.sessionId[0] : req.params.sessionId;
  const params = GetChatSessionParams.safeParse({ sessionId: raw });
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const sessionId = parseInt(params.data.sessionId, 10);

  const [session] = await db
    .select()
    .from(chatSessionsTable)
    .where(eq(chatSessionsTable.id, sessionId));

  if (!session) {
    res.status(404).json({ error: "Session not found" });
    return;
  }

  const messages = await db
    .select()
    .from(chatMessagesTable)
    .where(eq(chatMessagesTable.sessionId, sessionId))
    .orderBy(chatMessagesTable.createdAt);

  const result = {
    id: String(session.id),
    title: session.title,
    model: session.model,
    messages: messages.map(m => ({
      id: String(m.id),
      role: m.role,
      content: m.content,
      createdAt: m.createdAt.toISOString(),
    })),
    createdAt: session.createdAt.toISOString(),
    updatedAt: session.updatedAt.toISOString(),
  };

  res.json(GetChatSessionResponse.parse(result));
});

router.delete("/chat/sessions", async (req, res): Promise<void> => {
  await db.delete(chatMessagesTable);
  await db.delete(chatSessionsTable);
  res.sendStatus(204);
});

router.delete("/chat/sessions/:sessionId", async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.sessionId) ? req.params.sessionId[0] : req.params.sessionId;
  const params = DeleteChatSessionParams.safeParse({ sessionId: raw });
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const sessionId = parseInt(params.data.sessionId, 10);
  await db.delete(chatSessionsTable).where(eq(chatSessionsTable.id, sessionId));
  res.sendStatus(204);
});

router.patch("/chat/sessions/:sessionId", async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.sessionId) ? req.params.sessionId[0] : req.params.sessionId;
  const sessionId = parseInt(raw, 10);
  if (isNaN(sessionId)) { res.status(400).json({ error: "Invalid session id" }); return; }
  const { title } = req.body as { title?: unknown };
  if (typeof title !== "string" || !title.trim()) { res.status(400).json({ error: "title required" }); return; }
  await db.update(chatSessionsTable).set({ title: title.trim() }).where(eq(chatSessionsTable.id, sessionId));
  res.sendStatus(204);
});

router.post("/chat", async (req, res): Promise<void> => {
  const parsed = SendChatMessageBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const { model, message, sessionId, systemPrompt, codeContext, images, mode } = parsed.data;

  // --- Auto-fetch any URLs mentioned in the message so the AI can analyse them ---
  const urlMatches = [...new Set(
    (message.match(/https?:\/\/[^\s"'<>)`]+/g) ?? []).map(u => u.replace(/[.,;:!?]+$/, ""))
  )].slice(0, 3); // max 3 URLs per message

  let urlContext = "";
  if (urlMatches.length > 0) {
    const fetched = await Promise.allSettled(
      urlMatches.map(async (url) => {
        const resp = await fetch(url, {
          headers: { "User-Agent": "CodeHub/1.0", Accept: "application/json, text/plain, */*" },
          signal: AbortSignal.timeout(7000),
          redirect: "follow",
        });
        const ct = resp.headers.get("content-type") ?? "";
        let body = await resp.text();
        // Trim very long responses
        if (body.length > 4000) body = body.slice(0, 4000) + "\n… [truncated]";
        return { url, status: resp.status, ct, body };
      })
    );
    const parts: string[] = [];
    for (const r of fetched) {
      if (r.status === "fulfilled") {
        parts.push(`URL: ${r.value.url}\nHTTP: ${r.value.status}  Content-Type: ${r.value.ct}\n---\n${r.value.body}`);
      } else {
        const u = urlMatches[fetched.indexOf(r)];
        parts.push(`URL: ${u}\nError: ${String((r as PromiseRejectedResult).reason)}`);
      }
    }
    urlContext = parts.join("\n\n===\n\n");
  }

  let dbSessionId: number | null = null;
  const userContent = message + (images?.length ? ` [${images.length} image(s) attached]` : "");

  if (sessionId) {
    dbSessionId = parseInt(sessionId, 10);
    await db
      .insert(chatMessagesTable)
      .values({ sessionId: dbSessionId, role: "user", content: userContent });
  }

  const baseSystem = systemPrompt
    ? systemPrompt
    : "You are an expert coding assistant. Help the user write, debug, and understand code.";

  const systemMsg = [
    baseSystem,
    codeContext ? `\n\nCode context:\n\`\`\`\n${codeContext}\n\`\`\`` : "",
    urlContext ? `\n\nFetched URL content (live data retrieved right now):\n\n${urlContext}` : "",
  ].join("");

  // Load conversation history so the AI has full context
  const historyMessages: { role: "user" | "assistant"; content: string }[] = [];

  if (dbSessionId) {
    const prevMessages = await db
      .select()
      .from(chatMessagesTable)
      .where(eq(chatMessagesTable.sessionId, dbSessionId))
      .orderBy(chatMessagesTable.createdAt);

    // Include all messages except the one we just inserted
    for (let i = 0; i < prevMessages.length - 1; i++) {
      const m = prevMessages[i];
      if (m.role === "user" || m.role === "assistant") {
        // Strip stored [REASONING]...[/REASONING] from history to keep prompt clean
        const content = m.content.replace(/^\[REASONING\][\s\S]*?\[\/REASONING\]/, "").trim();
        historyMessages.push({ role: m.role as "user" | "assistant", content });
      }
    }
  }

  // Build a single `prompt` string — the external API uses {"prompt":"...", "model":"..."}
  // NOT the OpenAI messages array format.
  let prompt: string;
  if (historyMessages.length > 0) {
    // Format history as readable conversation so the model has context
    const historyText = historyMessages
      .map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.content}`)
      .join("\n\n");
    prompt = `${systemMsg}\n\nConversation so far:\n${historyText}\n\nUser: ${message}\nAssistant:`;
  } else {
    prompt = `${systemMsg}\n\nUser: ${message}\nAssistant:`;
  }

  let aiContent = "";
  let aiReasoning: string | undefined;

  try {
    // The external API expects: { model, prompt, mode? }  — NOT messages array
    const reqBody: Record<string, unknown> = { model, prompt };
    if (mode && mode !== "normal") reqBody.mode = mode;

    req.log.info({ model, mode, promptLen: prompt.length }, "Sending to external AI /chat/completions");

    const chatResponse = await fetch(`${CHAT_API_BASE}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(reqBody),
    });

    const contentType = chatResponse.headers.get("content-type") ?? "";
    const rawBody = await chatResponse.text();

    req.log.info(
      { model, mode, status: chatResponse.status, contentType, preview: rawBody.slice(0, 300) },
      "External AI response"
    );

    if (!chatResponse.ok) {
      aiContent = `[MODEL_ERROR] The AI service returned HTTP ${chatResponse.status}. Try a different model.`;
      setModelStatus(model, "fail");
    } else if (rawBody.trim()) {
      try {
        const data = JSON.parse(rawBody) as Record<string, unknown>;

        // New API format: { provider, model, reply, reasoning }
        if (typeof data.reply === "string") {
          // Strip API metadata block: <details>...</details> appended to every reply
          aiContent = data.reply.replace(/<details[\s\S]*?<\/details>/gi, "").trim();
          if (typeof data.reasoning === "string" && data.reasoning.trim()) {
            aiReasoning = data.reasoning.replace(/<details[\s\S]*?<\/details>/gi, "").trim();
          }
        }
        // Fallback: OpenAI choices format
        else if (Array.isArray(data.choices) && data.choices.length > 0) {
          const choice = data.choices[0] as Record<string, unknown>;
          const msgObj = choice.message as Record<string, unknown> | undefined;
          aiContent = (msgObj && typeof msgObj.content === "string") ? msgObj.content : "";
        }
        // Fallback: plain text fields
        else if (typeof data.content === "string") {
          aiContent = data.content;
        } else if (typeof data.text === "string") {
          aiContent = data.text;
        }
        // Detect error response
        else if (typeof data.error === "string") {
          aiContent = `[MODEL_ERROR] ${data.error}. Please choose a different model.`;
          setModelStatus(model, "fail");
        } else {
          aiContent = rawBody.trim();
        }
      } catch {
        aiContent = rawBody.trim();
      }

      if (aiContent) {
        // Detect known API error strings embedded in the response
        const isApiError =
          aiContent.includes("Groq failed") ||
          aiContent.includes("Provider returned error") ||
          aiContent.includes("is not a valid model ID") ||
          aiContent.includes("No endpoints found") ||
          aiContent.includes("is ambiguous") ||
          aiContent.includes("requires more credits") ||
          aiContent.includes("Model not found");

        if (isApiError && !aiContent.startsWith("[MODEL_ERROR]")) {
          req.log.warn({ model, response: aiContent }, "Model unavailable — API error in response");
          setModelStatus(model, "fail");
          aiContent = `[MODEL_ERROR] ${aiContent.split(".")[0]}. Please choose a different model.`;
        } else if (!aiContent.startsWith("[MODEL_ERROR]")) {
          setModelStatus(model, "ok");
        }
      } else {
        // Empty reply — model didn't respond
        setModelStatus(model, "fail");
        aiContent = `[MODEL_ERROR] The model "${model}" returned an empty response. Try a different model.`;
      }
    } else {
      aiContent = "[MODEL_ERROR] The model returned an empty response. Try rephrasing or choose a different model.";
      setModelStatus(model, "fail");
    }
  } catch (err) {
    req.log.error({ err }, "Chat API request failed");
    aiContent = "⚠️ Could not reach the AI service. Please check your connection and try again.";
  }

  // Store reasoning alongside content (prefix with special marker)
  const storedContent = aiReasoning
    ? `[REASONING]${aiReasoning}[/REASONING]${aiContent}`
    : aiContent;

  if (dbSessionId) {
    const [msg] = await db
      .insert(chatMessagesTable)
      .values({ sessionId: dbSessionId, role: "assistant", content: storedContent })
      .returning();

    const allMsgs = await db.select().from(chatMessagesTable).where(eq(chatMessagesTable.sessionId, dbSessionId));

    // Auto-title from the first user message (on the very first exchange)
    let autoTitle: string | undefined;
    if (allMsgs.length === 2) {
      const firstUser = allMsgs.find(m => m.role === "user");
      if (firstUser) {
        const raw = firstUser.content.replace(/\[.*?image.*?\]/gi, "").trim();
        autoTitle = raw.slice(0, 60) + (raw.length > 60 ? "…" : "");
      }
    }

    await db
      .update(chatSessionsTable)
      .set({
        messageCount: allMsgs.length,
        updatedAt: new Date(),
        ...(autoTitle ? { title: autoTitle } : {}),
      })
      .where(eq(chatSessionsTable.id, dbSessionId));

    res.json(SendChatMessageResponse.parse({
      id: String(msg.id),
      sessionId: String(dbSessionId),
      content: aiContent,
      reasoning: aiReasoning,
      model,
      tokens: Math.ceil(aiContent.length / 4),
      createdAt: msg.createdAt.toISOString(),
    }));
    return;
  }

  res.json(SendChatMessageResponse.parse({
    id: crypto.randomUUID(),
    content: aiContent,
    reasoning: aiReasoning,
    model,
    tokens: Math.ceil(aiContent.length / 4),
    createdAt: new Date().toISOString(),
  }));
});

export default router;
