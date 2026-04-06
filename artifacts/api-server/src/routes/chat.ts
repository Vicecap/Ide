import { Router, type IRouter } from "express";
import { eq, desc } from "drizzle-orm";
import { db, chatSessionsTable, chatMessagesTable } from "@workspace/db";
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

  const { model, message, sessionId, systemPrompt, codeContext, images } = parsed.data;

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

  // Build user content — support vision models with images
  type ContentPart =
    | { type: "text"; text: string }
    | { type: "image_url"; image_url: { url: string } };

  const currentUserContent: string | ContentPart[] = images?.length
    ? [
        { type: "text" as const, text: message },
        ...images.map((url) => ({
          type: "image_url" as const,
          image_url: { url },
        })),
      ]
    : message;

  // Load conversation history so the AI has full context
  type HistoryMsg = { role: "user" | "assistant" | "system"; content: string | ContentPart[] };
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

  const messages: HistoryMsg[] = [
    { role: "system", content: systemMsg },
    ...historyMessages,
    { role: "user", content: currentUserContent },
  ];

  let aiContent = "";

  try {
    const chatResponse = await fetch(`${CHAT_API_BASE}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model, messages }),
    });

    if (!chatResponse.ok) {
      req.log.warn({ status: chatResponse.status }, "Chat API non-200");
      aiContent = "I'm sorry, the AI service returned an error. Please try again.";
    } else {
      const contentType = chatResponse.headers.get("content-type") ?? "";
      if (contentType.includes("text/plain") || contentType.includes("text/html")) {
        // API returns plain text
        aiContent = (await chatResponse.text()).trim();
      } else {
        try {
          const data = await chatResponse.json() as Record<string, unknown>;
          aiContent = extractContent(data);
        } catch {
          // Fallback: try reading as text
          aiContent = (await chatResponse.text()).trim() || "No response received.";
        }
      }
    }
  } catch (err) {
    req.log.error({ err }, "Chat API request failed");
    aiContent = "I'm sorry, I couldn't connect to the AI service. Please check your connection.";
  }

  if (dbSessionId) {
    const [msg] = await db
      .insert(chatMessagesTable)
      .values({ sessionId: dbSessionId, role: "assistant", content: aiContent })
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
      model,
      tokens: Math.ceil(aiContent.length / 4),
      createdAt: msg.createdAt.toISOString(),
    }));
    return;
  }

  res.json(SendChatMessageResponse.parse({
    id: crypto.randomUUID(),
    content: aiContent,
    model,
    tokens: Math.ceil(aiContent.length / 4),
    createdAt: new Date().toISOString(),
  }));
});

function extractContent(data: Record<string, unknown>): string {
  if (typeof data.content === "string") return data.content;
  if (typeof data.text === "string") return data.text;
  if (typeof data.message === "string") return data.message;
  if (typeof data.response === "string") return data.response;
  if (Array.isArray(data.choices) && data.choices.length > 0) {
    const choice = data.choices[0] as Record<string, unknown>;
    const msgObj = choice.message as Record<string, unknown> | undefined;
    if (msgObj && typeof msgObj.content === "string") return msgObj.content;
    if (typeof choice.text === "string") return choice.text;
  }
  if (data.candidates && Array.isArray(data.candidates)) {
    const cand = data.candidates[0] as Record<string, unknown>;
    const parts = (cand.content as Record<string, unknown> | undefined)?.parts;
    if (Array.isArray(parts) && parts.length > 0) {
      const part = parts[0] as Record<string, unknown>;
      if (typeof part.text === "string") return part.text;
    }
  }
  return JSON.stringify(data);
}

export default router;
