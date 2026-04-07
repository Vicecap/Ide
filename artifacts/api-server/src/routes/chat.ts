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

router.post("/chat", async (req, res): Promise<void> => {
  const parsed = SendChatMessageBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const { model, message, sessionId, systemPrompt, codeContext, images, mode } = parsed.data;

  let dbSessionId: number | null = null;
  const userContent = message + (images?.length ? ` [${images.length} image(s) attached]` : "");

  if (sessionId) {
    dbSessionId = parseInt(sessionId, 10);
    await db
      .insert(chatMessagesTable)
      .values({ sessionId: dbSessionId, role: "user", content: userContent });
  }

  const systemMsg = systemPrompt
    ? systemPrompt + (codeContext ? `\n\nCode context:\n\`\`\`\n${codeContext}\n\`\`\`` : "")
    : codeContext
    ? `You are an expert coding assistant. The user is working with this code:\n\`\`\`\n${codeContext}\n\`\`\``
    : "You are an expert coding assistant. Help the user write, debug, and understand code.";

  // Load conversation history so the AI has full context
  type HistoryMsg = { role: "user" | "assistant" | "system"; content: string };
  const historyMessages: HistoryMsg[] = [];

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
        historyMessages.push({ role: m.role, content: m.content });
      }
    }
  }

  // Build message list for /chat/completions
  // Inject system instruction into the first user turn so models that ignore "system" role still see it
  const systemPrefix = `[Instructions: ${systemMsg}]\n\n`;

  let finalMessages: HistoryMsg[];
  if (historyMessages.length > 0) {
    const firstUserIdx = historyMessages.findIndex((m) => m.role === "user");
    const patchedHistory = historyMessages.map((m, i) =>
      i === firstUserIdx ? { ...m, content: systemPrefix + m.content } : m
    );
    finalMessages = [
      { role: "system", content: systemMsg },
      ...patchedHistory,
      { role: "user", content: message },
    ];
  } else {
    finalMessages = [
      { role: "system", content: systemMsg },
      { role: "user", content: systemPrefix + message },
    ];
  }

  let aiContent = "";
  let aiReasoning: string | undefined;

  try {
    // Build request body for new /chat/completions endpoint
    const reqBody: Record<string, unknown> = { model, messages: finalMessages };
    if (mode && mode !== "normal") reqBody.mode = mode;
    if (images?.length) reqBody.images = images;

    req.log.info({ model, mode, msgCount: finalMessages.length }, "Sending to external AI /chat/completions");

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
          aiContent = data.reply;
          if (typeof data.reasoning === "string" && data.reasoning.trim()) {
            aiReasoning = data.reasoning;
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

    await db
      .update(chatSessionsTable)
      .set({
        messageCount: (await db.select().from(chatMessagesTable).where(eq(chatMessagesTable.sessionId, dbSessionId))).length,
        updatedAt: new Date(),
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
